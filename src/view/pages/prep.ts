import type { AppShell } from "../../app/index.ts";
import type { Page, RenderContext, TouchInput } from "../../app/types.ts";
import {
  isOffsetInGrid,
  offsetToPixelFixed,
  pixelFixedToPx,
} from "../../core/hex/index.ts";
import { zhexiaMap } from "../../core/map/index.ts";
import type { PlatformCanvas2DContext, PlatformSystemInfo } from "../../platform/types.ts";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../canvas/viewport.ts";
import { drawButton, drawPressTint, hitTestButton } from "../ui/button.ts";
import {
  GENERAL_HP_BAR_SCALE,
  computeTokenHpBarAbove,
  drawDashedRect,
  drawText,
  estimateTextWidth,
  fillCircle,
  fillRoundedRect,
  strokeRoundedRect,
  wrapTextLines,
} from "../ui/draw.ts";
import type { Rect } from "../ui/nine-slice.ts";
import {
  computeSafeAreaInsets,
  getCapsuleAwareContentRight,
} from "../ui/safe-area.ts";
import type {
  LogicalCapsuleRect,
  SafeAreaInsets,
} from "../ui/safe-area.ts";
import { createTheme, token } from "../ui/tokens.ts";
import type { UiPreferences, UiTheme } from "../ui/tokens.ts";
import {
  PREP_RULES_TITLE,
  buildPrepRulesModel,
  computePrepRulesLayout,
  drawPrepRulesModal,
  hitTestPrepRules,
  hitTestPrepRulesCloseButton,
} from "./prep-rules.ts";
import type {
  PrepRulesLayout,
  PrepRulesModel,
  PrepTables,
} from "./prep-rules.ts";

export const PREP_SCREEN_ID = "SCR-05" as const;
export const PREP_PAGE_ID = "SCR-05" as const;

export const PREP_DRAWER_MS = 420 as const;
export const PREP_TOP_BAR_HEIGHT = 88;
export const PREP_FIELD_X = 12;
export const PREP_FIELD_WIDTH = 726;
export const PREP_FARM_ROW_HEIGHT = 100;
export const PREP_OPS_HEIGHT = 308;
export const PREP_STAGE_LOGICAL_WIDTH = 720;
export const PREP_STAGE_LOGICAL_HEIGHT = 960;
export const PREP_BARRACKS_PAGE_SIZE = 6;
export const PREP_BARRACKS_PAGE_COUNT = 2;
export const PREP_BARRACKS_CAPACITY = 12;
export const PREP_CARD_WIDTH = 106;
export const PREP_CARD_HEIGHT = 106;
export const PREP_CARD_HEIGHT_LARGE_TEXT = 120;
export const PREP_CARD_GAP = 8;
export const PREP_ACTION_HEIGHT = 88;
export const PREP_RULES_BUTTON_WIDTH = 88;
export const PREP_PAGER_VISUAL_WIDTH = 48;
export const PREP_PAGER_VISUAL_HEIGHT = 44;
export const PREP_PAGER_HIT_SIZE = 88;
export const PREP_PAGER_VISUAL_GAP = 40;
export const PREP_PAGER_WIDTH =
  PREP_PAGER_VISUAL_WIDTH * 2 + PREP_PAGER_VISUAL_GAP;
export const PREP_RECRUIT_COST_GOLD = 4;
export const PREP_SWAP_COST_GOLD = 4;
export const PREP_DEFAULT_ROUNDS = 10;
export const PREP_DEFAULT_PREP_SECONDS = 15;
export const PREP_URGENT_SECONDS = 5;
export const PREP_MAX_FARM_SLOTS = 7;

export const PREP_HINT_LEFT = "单击=出战/招农 · 占粮 1/2";
export const PREP_HINT_RIGHT = "长按 400ms = 重掷该格 4 金";
export const PREP_RECRUIT_LABEL = "征兵";
export const PREP_RECRUIT_COST_HINT = "4金币";
export const PREP_RULES_LABEL = "规";
export const PREP_LOCK_LABEL = "锁定本回合";
export const PREP_BACK_LABEL = "‹";
export const PREP_TECH_LABEL = "技";
export const PREP_SETTINGS_LABEL = "置";
export const PREP_EMPTY_SLOT_LABEL = "空位";
export const PREP_FARM_FULL_NOTICE = "屯田位已满，无法招农";
export const PREP_TEAM_COLLAPSED_LIMIT = 10;
export const PREP_TEAM_ZOOM_COLUMNS = 10;
export const PREP_TEAM_HEADER_VISUAL = 64;
export const PREP_TEAM_RAIL_WIDTH = 64;
export const PREP_TEAM_ZOOM_BUTTON_HEIGHT = 44;
export const PREP_TEAM_TOUCH_SIZE = 88;
export const PREP_TEAM_ALLY_LABEL = "我方";
export const PREP_TEAM_ENEMY_LABEL = "敌方";
export const PREP_TEAM_ALLY_TITLE = "我方出战队伍";
export const PREP_TEAM_ENEMY_TITLE = "敌方公开队伍";
export const PREP_TEAM_ALLY_HINT = "本回合已确认 · 待入场 · 在场";
export const PREP_TEAM_ENEMY_HINT = "仅已公开/在场信息";
export const PREP_TEAM_EMPTY_LABEL = "暂无";

export type PrepCardKind = "troop" | "general" | "farmer";
export type PrepCardState =
  | "normal"
  | "new"
  | "ready"
  | "fused"
  | "pending"
  | "swapping"
  | "food_short";

export interface PrepCardModel {
  readonly kind: PrepCardKind;
  readonly state: PrepCardState;
  readonly glyph: string;
  readonly dimGlyph?: string;
  readonly stateText?: string;
  readonly swapProgress?: number;
  readonly selected?: boolean;
  readonly badge?: string;
}

export type PrepFarmSlotState = "empty" | "tilling" | "producing" | "short_gold";

export type PrepFarmSlotModel =
  | { readonly state: "empty" }
  | { readonly state: "tilling"; readonly progress: number }
  | {
      readonly state: "producing";
      readonly progress: number;
      readonly yieldPerRound?: number;
    }
  | { readonly state: "short_gold"; readonly shortfall: number };

export type PrepLockState = "none" | "locked" | "timeout";

export interface PrepWallModel {
  readonly hp: number;
  readonly maxHp: number;
}

export interface PrepTokenModel {
  readonly col: number;
  readonly row: number;
  readonly glyph: string;
  readonly side: "ally" | "enemy";
  readonly kind?: "unit" | "general" | "farmer";
  readonly hpRatio?: number;
}

export type PrepTeamSide = "ally" | "enemy";
export type PrepTeamMemberKind = "unit" | "general" | "farmer";
export type PrepTeamMemberStatus =
  | "on_field"
  | "pending_entry"
  | "awaiting_spawn"
  | "farm";

export interface PrepTeamMember {
  readonly id: string;
  readonly kind: PrepTeamMemberKind;
  readonly glyph: string;
  readonly name?: string;
  readonly status?: PrepTeamMemberStatus;
}

export interface PrepTeamRoster {
  readonly ally: readonly PrepTeamMember[];
  readonly enemy: readonly PrepTeamMember[];
}

export interface PrepTeamUIState {
  readonly allyCollapsed?: boolean;
  readonly enemyCollapsed?: boolean;
  readonly zoom?: PrepTeamSide | null;
}

export interface PrepTeamResolvedUIState {
  readonly allyCollapsed: boolean;
  readonly enemyCollapsed: boolean;
  readonly zoom: PrepTeamSide | null;
}

export interface PrepTeamItemLayout {
  readonly index: number;
  readonly rect: Rect;
  readonly member: PrepTeamMember;
}

export interface PrepTeamSideLayout {
  readonly side: PrepTeamSide;
  readonly collapsed: boolean;
  readonly label: string;
  readonly countText: string;
  readonly railRect: Rect;
  readonly headerRect: Rect;
  readonly headerHitRect: Rect;
  readonly itemZoneRect: Rect;
  readonly items: readonly PrepTeamItemLayout[];
  readonly total: number;
  readonly visibleCount: number;
  readonly overflowCount: number;
  readonly more: boolean;
  readonly moreText: string | null;
  readonly zoomButtonRect: Rect | null;
  readonly zoomHitRect: Rect | null;
  readonly toggleIndicator: "open" | "close";
}

export interface PrepTeamZoomLayout {
  readonly side: PrepTeamSide;
  readonly title: string;
  readonly hint: string;
  readonly maskRect: Rect;
  readonly panelRect: Rect;
  readonly contentRect: Rect;
  readonly closeRect: Rect;
  readonly closeHitRect: Rect;
  readonly rows: readonly (readonly PrepTeamItemLayout[])[];
  readonly items: readonly PrepTeamItemLayout[];
  readonly cellWidth: number;
  readonly cellHeight: number;
}

export interface PrepTeamBarsLayout {
  readonly ally: PrepTeamSideLayout;
  readonly enemy: PrepTeamSideLayout;
  readonly zoom: PrepTeamZoomLayout | null;
}

export interface PrepNoticeModel {
  readonly tone: "info" | "success" | "warning" | "failure";
  readonly text: string;
}

export interface PrepSceneModel {
  readonly stateId: string;
  readonly round: number;
  readonly roundsTotal: number;
  readonly phaseLabel: string;
  readonly countdownSeconds: number;
  readonly gold: number;
  readonly foodUsed: number;
  readonly foodCap: number;
  readonly foodShort?: boolean;
  readonly goldShort?: boolean;
  readonly pendingEntry: number;
  readonly enemyWall: PrepWallModel;
  readonly allyWall: PrepWallModel;
  readonly farmSlots: readonly PrepFarmSlotModel[];
  readonly barracks: readonly (PrepCardModel | null)[];
  readonly pageIndex?: number;
  readonly selectedSlot?: number | null;
  readonly notice?: PrepNoticeModel | null;
  readonly lockState?: PrepLockState;
  readonly tokens?: readonly PrepTokenModel[];
  readonly team?: PrepTeamRoster;
  readonly recruitCost?: number;
  readonly swapCost?: number;
}

export interface PrepActionEvent {
  readonly type:
    | "back"
    | "tech"
    | "settings"
    | "card"
    | "card-long-press"
    | "recruit"
    | "lock"
    | "page"
    | "farm";
  readonly source: "tap" | "longPress" | "system" | "pager" | "swipe";
  readonly slotIndex?: number;
  readonly pageIndex?: number;
  readonly stateId: string;
}

export interface PrepLayoutOptions {
  readonly safeTop?: number;
  readonly safeBottom?: number;
  readonly logicalHeight?: number;
  readonly capsule?: LogicalCapsuleRect | null;
}

export interface PrepPagerLayout {
  readonly rect: Rect;
  readonly prevVisualRect: Rect;
  readonly nextVisualRect: Rect;
  readonly prevHitRect: Rect;
  readonly nextHitRect: Rect;
}

export interface PrepLayout {
  readonly width: number;
  readonly height: number;
  readonly safeTop: number;
  readonly safeBottom: number;
  readonly topBarRect: Rect;
  readonly backRect: Rect;
  readonly techRect: Rect;
  readonly settingsRect: Rect;
  readonly statusChipRect: Rect;
  readonly statusText: string;
  readonly statusFontSize: number;
  readonly timerRect: Rect;
  readonly timerText: string;
  readonly timerFontSize: number;
  readonly timerUrgent: boolean;
  readonly contentRight: number;
  readonly fieldRect: Rect;
  readonly stageRect: Rect;
  readonly stageScale: number;
  readonly enemyWallBandRect: Rect;
  readonly allyWallBandRect: Rect;
  readonly farmRect: Rect;
  readonly farmSlotRects: readonly Rect[];
  readonly farmYieldPillRect: Rect;
  readonly farmYieldText: string;
  readonly farmYieldCount: number;
  readonly opsRect: Rect;
  readonly titleRect: Rect;
  readonly pager: PrepPagerLayout;
  readonly hintLeftX: number;
  readonly hintRightX: number;
  readonly hintY: number;
  readonly hintFontSize: number;
  readonly barracksRect: Rect;
  readonly barracksOccupied: number;
  readonly cardRects: readonly Rect[];
  readonly cardHeight: number;
  readonly actionsRect: Rect;
  readonly recruitButton: Rect;
  readonly rulesButton: Rect;
  readonly lockButton: Rect;
  readonly lockedCoverRect: Rect;
  readonly lockedCardRect: Rect;
  readonly lockedTitleText: string;
  readonly lockedMessageText: string;
  readonly lockedNoteText: string;
}

const BARRACKS_PAD_TOP_DEFAULT = 8;
const BARRACKS_GAP_DEFAULT = 4;
const BARRACKS_PAD_TOP_LARGE = 4;
const BARRACKS_GAP_LARGE = 2;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function compactBarracksForDisplay(scene: PrepSceneModel): {
  readonly cards: readonly (PrepCardModel | null)[];
  readonly slotIndices: readonly number[];
} {
  const cards: (PrepCardModel | null)[] = [];
  const slotIndices: number[] = [];
  const limit = Math.min(PREP_BARRACKS_CAPACITY, scene.barracks.length);
  for (let index = 0; index < limit; index += 1) {
    const card = scene.barracks[index] ?? null;
    if (card === null) continue;
    cards.push(card);
    slotIndices.push(index);
  }
  return {
    cards: Object.freeze(cards),
    slotIndices: Object.freeze(slotIndices),
  };
}

export function visiblePrepBarracksSlotMap(
  scene: PrepSceneModel,
): readonly number[] {
  return compactBarracksForDisplay(scene).slotIndices;
}

function normalizePageIndex(value: number | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return 0;
  }
  return clamp(Math.trunc(value), 0, PREP_BARRACKS_PAGE_COUNT - 1);
}

function normalizeProgress(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return clamp(value, 0, 1);
}

export function normalizePrepScene(scene: PrepSceneModel): PrepSceneModel {
  const barracks: (PrepCardModel | null)[] = [];
  for (let index = 0; index < PREP_BARRACKS_CAPACITY; index += 1) {
    barracks.push(scene.barracks[index] ?? null);
  }
  const farmSlots = scene.farmSlots.slice(0, PREP_MAX_FARM_SLOTS);
  return Object.freeze({
    ...scene,
    barracks: Object.freeze(barracks),
    farmSlots: Object.freeze(
      farmSlots.map((slot) => Object.freeze({ ...slot })),
    ),
    tokens: Object.freeze((scene.tokens ?? []).map((t) => Object.freeze({ ...t }))),
    team: scene.team
      ? Object.freeze({
          ally: Object.freeze(scene.team.ally.map((m) => Object.freeze({ ...m }))),
          enemy: Object.freeze(scene.team.enemy.map((m) => Object.freeze({ ...m }))),
        })
      : undefined,
    pageIndex:
      scene.pageIndex === undefined
        ? undefined
        : normalizePageIndex(scene.pageIndex),
    lockState: scene.lockState ?? "none",
    notice: scene.notice ?? null,
  });
}

export function createDefaultPrepScene(
  overrides: Partial<PrepSceneModel> = {},
): PrepSceneModel {
  const base: PrepSceneModel = {
    stateId: "SCR05-P01",
    round: 3,
    roundsTotal: PREP_DEFAULT_ROUNDS,
    phaseLabel: "备战",
    countdownSeconds: PREP_DEFAULT_PREP_SECONDS,
    gold: 24,
    foodUsed: 5,
    foodCap: 24,
    pendingEntry: 2,
    enemyWall: { hp: 5000, maxHp: 5000 },
    allyWall: { hp: 5000, maxHp: 5000 },
    farmSlots: [
      { state: "producing", progress: 0.6 },
      { state: "tilling", progress: 0.4 },
      { state: "empty" },
      { state: "empty" },
    ],
    barracks: [
      { kind: "troop", state: "normal", glyph: "刀" },
      { kind: "troop", state: "normal", glyph: "枪" },
      {
        kind: "general",
        state: "pending",
        glyph: "关",
        dimGlyph: "羽",
        stateText: "缺羽 1/2",
      },
      {
        kind: "general",
        state: "pending",
        glyph: "张",
        dimGlyph: "飞",
        stateText: "缺飞 1/2",
      },
      { kind: "troop", state: "normal", glyph: "弓" },
      { kind: "farmer", state: "normal", glyph: "农" },
      null,
      null,
      null,
      null,
      null,
      null,
    ],
    pageIndex: 0,
    selectedSlot: null,
    notice: null,
    lockState: "none",
    tokens: [
      { col: 9, row: 8, glyph: "刀", side: "enemy", kind: "unit" },
    ],
    recruitCost: PREP_RECRUIT_COST_GOLD,
    swapCost: PREP_SWAP_COST_GOLD,
  };
  return normalizePrepScene({ ...base, ...overrides });
}

export function resolvePrepCountdown(scene: PrepSceneModel): {
  readonly text: string;
  readonly urgent: boolean;
} {
  const lockState = scene.lockState ?? "none";
  if (lockState !== "none") {
    return { text: "—", urgent: false };
  }
  const seconds = Math.max(0, Math.floor(scene.countdownSeconds));
  return {
    text: `${String(seconds).padStart(2, "0")}s`,
    urgent: seconds <= PREP_URGENT_SECONDS,
  };
}

export function computeFarmYieldCount(
  farmSlots: readonly PrepFarmSlotModel[],
): number {
  let total = 0;
  for (const slot of farmSlots) {
    if (slot.state === "producing") {
      total += slot.yieldPerRound ?? 1;
    }
  }
  return total;
}

export function computePrepLayout(
  theme: UiTheme,
  options: PrepLayoutOptions = {},
): PrepLayout {
  const safeTop = Math.max(0, options.safeTop ?? 0);
  const safeBottom = Math.max(0, options.safeBottom ?? 0);
  const logicalHeight = options.logicalHeight ?? LOGICAL_HEIGHT;
  const largeText = theme.preferences.largeText;
  const cardHeight = largeText
    ? PREP_CARD_HEIGHT_LARGE_TEXT
    : PREP_CARD_HEIGHT;

  const topBarRect: Rect = Object.freeze({
    x: 0,
    y: safeTop,
    width: LOGICAL_WIDTH,
    height: PREP_TOP_BAR_HEIGHT,
  });
  const backRect: Rect = Object.freeze({
    x: 8,
    y: safeTop,
    width: 88,
    height: 88,
  });
  const techRect: Rect = Object.freeze({
    x: 96,
    y: safeTop,
    width: 88,
    height: 88,
  });
  const settingsRect: Rect = Object.freeze({
    x: 184,
    y: safeTop,
    width: 88,
    height: 88,
  });
  const rulesRect: Rect = Object.freeze({
    x: 272,
    y: safeTop,
    width: PREP_RULES_BUTTON_WIDTH,
    height: 88,
  });

  const contentRight = getCapsuleAwareContentRight(
    options.capsule,
    safeTop,
    safeTop + PREP_TOP_BAR_HEIGHT,
    theme.touch.capsuleAvoid,
  );
  const fieldHeight = Math.max(
    600,
    logicalHeight - safeTop - safeBottom - PREP_TOP_BAR_HEIGHT - PREP_OPS_HEIGHT,
  );
  const fieldRect: Rect = Object.freeze({
    x: PREP_FIELD_X,
    y: topBarRect.y + topBarRect.height,
    width: PREP_FIELD_WIDTH,
    height: fieldHeight,
  });

  const stageAreaHeight = fieldHeight - PREP_FARM_ROW_HEIGHT;
  const stageScale = Math.min(
    1,
    PREP_FIELD_WIDTH / PREP_STAGE_LOGICAL_WIDTH,
    stageAreaHeight / PREP_STAGE_LOGICAL_HEIGHT,
  );
  const stageWidth = PREP_STAGE_LOGICAL_WIDTH * stageScale;
  const stageHeight = PREP_STAGE_LOGICAL_HEIGHT * stageScale;
  const stageRect: Rect = Object.freeze({
    x: fieldRect.x + (fieldRect.width - stageWidth) / 2,
    y: fieldRect.y + (stageAreaHeight - stageHeight) / 2,
    width: stageWidth,
    height: stageHeight,
  });
  const wallBandX = stageRect.x + 8 * stageScale;
  const wallBandWidth = (PREP_STAGE_LOGICAL_WIDTH - 16) * stageScale;
  const wallBandHeight = 56 * stageScale;
  const enemyWallBandRect: Rect = Object.freeze({
    x: wallBandX,
    y: stageRect.y,
    width: wallBandWidth,
    height: wallBandHeight,
  });
  const allyWallBandRect: Rect = Object.freeze({
    x: wallBandX,
    y: stageRect.y + stageRect.height - wallBandHeight,
    width: wallBandWidth,
    height: wallBandHeight,
  });

  const farmRect: Rect = Object.freeze({
    x: fieldRect.x,
    y: fieldRect.y + fieldHeight - PREP_FARM_ROW_HEIGHT,
    width: fieldRect.width,
    height: PREP_FARM_ROW_HEIGHT,
  });

  const opsRect: Rect = Object.freeze({
    x: 0,
    y: fieldRect.y + fieldRect.height,
    width: LOGICAL_WIDTH,
    height: PREP_OPS_HEIGHT,
  });
  const barracksTopPad = largeText ? BARRACKS_PAD_TOP_LARGE : BARRACKS_PAD_TOP_DEFAULT;
  const barracksGap = largeText ? BARRACKS_GAP_LARGE : BARRACKS_GAP_DEFAULT;
  const titleRect: Rect = Object.freeze({
    x: 16,
    y: opsRect.y + barracksTopPad,
    width: 718,
    height: 88,
  });

  // Pager: two 48x44 visual arrows separated by a 40px visual gap; their
  // 88x88 hit zones touch exactly and never overlap.
  const pagerRect: Rect = Object.freeze({
    x: LOGICAL_WIDTH - 20 - PREP_PAGER_WIDTH,
    y: titleRect.y + (48 - PREP_PAGER_VISUAL_HEIGHT) / 2,
    width: PREP_PAGER_WIDTH,
    height: PREP_PAGER_VISUAL_HEIGHT,
  });
  const prevVisualRect: Rect = Object.freeze({
    x: pagerRect.x,
    y: pagerRect.y,
    width: PREP_PAGER_VISUAL_WIDTH,
    height: PREP_PAGER_VISUAL_HEIGHT,
  });
  const nextVisualRect: Rect = Object.freeze({
    x: pagerRect.x + PREP_PAGER_VISUAL_WIDTH + PREP_PAGER_VISUAL_GAP,
    y: pagerRect.y,
    width: PREP_PAGER_VISUAL_WIDTH,
    height: PREP_PAGER_VISUAL_HEIGHT,
  });
  const pagerCenterY = pagerRect.y + pagerRect.height / 2;
  const prevHitRect: Rect = Object.freeze({
    x: prevVisualRect.x + PREP_PAGER_VISUAL_WIDTH / 2 - PREP_PAGER_HIT_SIZE / 2,
    y: pagerCenterY - PREP_PAGER_HIT_SIZE / 2,
    width: PREP_PAGER_HIT_SIZE,
    height: PREP_PAGER_HIT_SIZE,
  });
  const nextHitRect: Rect = Object.freeze({
    x: nextVisualRect.x + PREP_PAGER_VISUAL_WIDTH / 2 - PREP_PAGER_HIT_SIZE / 2,
    y: pagerCenterY - PREP_PAGER_HIT_SIZE / 2,
    width: PREP_PAGER_HIT_SIZE,
    height: PREP_PAGER_HIT_SIZE,
  });
  const pager: PrepPagerLayout = Object.freeze({
    rect: pagerRect,
    prevVisualRect,
    nextVisualRect,
    prevHitRect,
    nextHitRect,
  });

  const hintY = titleRect.y + 66;
  const hintMaxWidth = titleRect.width - 16;
  const hintBaseSize = theme.typography.caption;
  const measureHints = (size: number): number =>
    estimateTextWidth(PREP_HINT_LEFT, size) +
    estimateTextWidth(PREP_HINT_RIGHT, size) +
    16;
  let hintFontSize = hintBaseSize;
  while (hintFontSize > 16 && measureHints(hintFontSize) > hintMaxWidth) {
    hintFontSize -= 1;
  }
  const hintLeftX = titleRect.x + 8;
  const hintRightX = titleRect.x + titleRect.width - 8;

  const topLeftEnd = rulesRect.x + rulesRect.width;
  const timerFontSize = theme.typography.h3;
  const timerTextSample = "00s";
  const timerWidth = Math.max(
    theme.typography.h3 * 1.6,
    estimateTextWidth(timerTextSample, timerFontSize) + 16,
  );
  const timerRect: Rect = Object.freeze({
    x: contentRight - timerWidth,
    y: topBarRect.y + (PREP_TOP_BAR_HEIGHT - 56) / 2,
    width: timerWidth,
    height: 56,
  });
  const statusTextBase = `第 ${PREP_DEFAULT_ROUNDS}/${PREP_DEFAULT_ROUNDS} 回合 · 备战`;
  let statusFontSize = theme.typography.caption;
  const chipAvailableWidth = timerRect.x - 8 - (topLeftEnd + 8);
  const chipPadH = 8;
  while (
    statusFontSize > 15 &&
    estimateTextWidth(statusTextBase, statusFontSize) + chipPadH * 2 >
      chipAvailableWidth
  ) {
    statusFontSize -= 1;
  }
  const statusChipWidth = Math.min(
    chipAvailableWidth,
    estimateTextWidth(statusTextBase, statusFontSize) + chipPadH * 2,
  );
  const statusChipRect: Rect = Object.freeze({
    x: timerRect.x - 8 - statusChipWidth,
    y: topBarRect.y + (PREP_TOP_BAR_HEIGHT - 44) / 2,
    width: statusChipWidth,
    height: 44,
  });

  const yieldTextSample = "每回合 +1 粮";
  const yieldFontSize = theme.typography.caption;
  const yieldPillWidth = Math.ceil(estimateTextWidth(yieldTextSample, yieldFontSize)) + 20;
  const yieldPillHeight = 32;
  const farmYieldPillRect: Rect = Object.freeze({
    x: farmRect.x + farmRect.width - 8 - yieldPillWidth,
    y: farmRect.y + 4,
    width: yieldPillWidth,
    height: yieldPillHeight,
  });

  const farmSlotRects = computeFarmSlotRects(farmRect, yieldPillWidth, 4);

  const barracksY = opsRect.y + barracksTopPad + 88 + barracksGap;
  const barracksRect: Rect = Object.freeze({
    x: 0,
    y: barracksY,
    width: LOGICAL_WIDTH,
    height: cardHeight,
  });
  const stripWidth =
    PREP_BARRACKS_PAGE_SIZE * PREP_CARD_WIDTH +
    (PREP_BARRACKS_PAGE_SIZE - 1) * PREP_CARD_GAP;
  const stripX = (LOGICAL_WIDTH - stripWidth) / 2;
  const cardRects: Rect[] = [];
  for (let index = 0; index < PREP_BARRACKS_PAGE_SIZE; index += 1) {
    cardRects.push(
      Object.freeze({
        x: stripX + index * (PREP_CARD_WIDTH + PREP_CARD_GAP),
        y: barracksY,
        width: PREP_CARD_WIDTH,
        height: cardHeight,
      }),
    );
  }
  const actionsY = barracksY + cardHeight + barracksGap;
  const actionsRect: Rect = Object.freeze({
    x: 16,
    y: actionsY,
    width: LOGICAL_WIDTH - 32,
    height: PREP_ACTION_HEIGHT,
  });
  const actionsGap = 8;
  const actionWidth = Math.floor((actionsRect.width - actionsGap) / 2);
  const recruitButton: Rect = Object.freeze({
    x: actionsRect.x,
    y: actionsRect.y,
    width: actionWidth,
    height: PREP_ACTION_HEIGHT,
  });
  const lockButton: Rect = Object.freeze({
    x: recruitButton.x + recruitButton.width + actionsGap,
    y: actionsRect.y,
    width: actionsRect.width - actionWidth - actionsGap,
    height: PREP_ACTION_HEIGHT,
  });
  const rulesButton: Rect = rulesRect;

  const stageCenterY = fieldRect.y + stageAreaHeight / 2;
  const lockedCardWidth = 480;
  const lockedCardHeight = 196;
  const lockedCardRect: Rect = Object.freeze({
    x: (LOGICAL_WIDTH - lockedCardWidth) / 2,
    y: stageCenterY - lockedCardHeight / 2,
    width: lockedCardWidth,
    height: lockedCardHeight,
  });

  return Object.freeze({
    width: LOGICAL_WIDTH,
    height: logicalHeight,
    safeTop,
    safeBottom,
    topBarRect,
    backRect,
    techRect,
    settingsRect,
    statusChipRect,
    statusText: "",
    statusFontSize,
    timerRect,
    timerText: "",
    timerFontSize,
    timerUrgent: false,
    contentRight,
    fieldRect,
    stageRect,
    stageScale,
    enemyWallBandRect,
    allyWallBandRect,
    farmRect,
    farmSlotRects,
    farmYieldPillRect,
    farmYieldText: "",
    farmYieldCount: 0,
    opsRect,
    titleRect,
    pager,
    hintLeftX,
    hintRightX,
    hintY,
    hintFontSize,
    barracksRect,
    barracksOccupied: 0,
    cardRects: Object.freeze(cardRects),
    cardHeight,
    actionsRect,
    recruitButton,
    rulesButton,
    lockButton,
    lockedCoverRect: Object.freeze({
      x: 0,
      y: opsRect.y,
      width: LOGICAL_WIDTH,
      height: PREP_OPS_HEIGHT,
    }),
    lockedCardRect,
    lockedTitleText: "",
    lockedMessageText: "",
    lockedNoteText: "",
  });
}

export function computeFarmSlotRects(
  farmRect: Rect,
  yieldPillWidth: number,
  slotCount: number,
): readonly Rect[] {
  const count = clamp(Math.trunc(slotCount), 1, PREP_MAX_FARM_SLOTS);
  const padding = 10;
  const gap = 8;
  const reservePill = count <= 5;
  const available =
    farmRect.width - padding * 2 - (reservePill ? yieldPillWidth + 8 : 0);
  const slotWidth = Math.min(
    147,
    Math.floor((available - gap * (count - 1)) / count),
  );
  const width = Math.max(88, slotWidth);
  const totalWidth = count * width + (count - 1) * gap;
  const startX =
    count <= 5 ? farmRect.x + padding : farmRect.x + (farmRect.width - totalWidth) / 2;
  const rects: Rect[] = [];
  for (let index = 0; index < count; index += 1) {
    rects.push(
      Object.freeze({
        x: startX + index * (width + gap),
        y: farmRect.y + (PREP_FARM_ROW_HEIGHT - 88) / 2,
        width,
        height: 88,
      }),
    );
  }
  return Object.freeze(rects);
}

export function computePrepLayoutForScene(
  theme: UiTheme,
  scene: PrepSceneModel,
  options: PrepLayoutOptions = {},
): PrepLayout {
  const base = computePrepLayout(theme, options);
  const countdown = resolvePrepCountdown(scene);
  const recruitCost = scene.recruitCost ?? PREP_RECRUIT_COST_GOLD;
  const statusText = `第 ${scene.round}/${scene.roundsTotal} 回合 · ${scene.phaseLabel}`;
  const chipPadH = 8;
  const measuredChipWidth =
    estimateTextWidth(statusText, base.statusFontSize) + chipPadH * 2;
  let statusFontSize = base.statusFontSize;
  const chipAvailableWidth = base.timerRect.x - 8 - (base.settingsRect.x + base.settingsRect.width + 8);
  while (
    statusFontSize > 12 &&
    estimateTextWidth(statusText, statusFontSize) + chipPadH * 2 >
      chipAvailableWidth
  ) {
    statusFontSize -= 1;
  }
  const chipWidth = Math.min(
    chipAvailableWidth,
    estimateTextWidth(statusText, statusFontSize) + chipPadH * 2,
  );
  const statusChipRect: Rect = Object.freeze({
    x: base.timerRect.x - 8 - chipWidth,
    y: base.statusChipRect.y,
    width: chipWidth,
    height: base.statusChipRect.height,
  });
  void measuredChipWidth;

  const farmYieldCount = computeFarmYieldCount(scene.farmSlots);
  const farmYieldText = `每回合 +${farmYieldCount} 粮`;
  const yieldFontSize = theme.typography.caption;
  const yieldPillWidth = Math.max(
    base.farmYieldPillRect.width,
    Math.ceil(estimateTextWidth(farmYieldText, yieldFontSize)) + 20,
  );
  const farmYieldPillRect: Rect = Object.freeze({
    ...base.farmYieldPillRect,
    x: base.farmRect.x + base.farmRect.width - 8 - yieldPillWidth,
    width: yieldPillWidth,
  });
  const farmSlotRects = computeFarmSlotRects(
    base.farmRect,
    yieldPillWidth,
    scene.farmSlots.length,
  );
  let barracksOccupied = 0;
  for (const card of scene.barracks) {
    if (card !== null && card !== undefined) {
      barracksOccupied += 1;
    }
  }
  const lockState = scene.lockState ?? "none";
  let lockedTitleText = "";
  let lockedMessageText = "";
  let lockedNoteText = "";
  if (lockState === "locked") {
    lockedTitleText = "已锁定";
    lockedMessageText = "等待对手…";
    lockedNoteText = "锁定后不可再操作";
  } else if (lockState === "timeout") {
    lockedTitleText = "已到截止时间";
    lockedMessageText = "本轮已自动提交，无法补做";
    lockedNoteText = "等待对手…";
  }
  void recruitCost;
  return Object.freeze({
    ...base,
    statusChipRect,
    statusText,
    timerText: countdown.text,
    timerUrgent: countdown.urgent,
    farmSlotRects,
    farmYieldPillRect,
    farmYieldText,
    farmYieldCount,
    barracksOccupied,
    lockedTitleText,
    lockedMessageText,
    lockedNoteText,
  });
}

export function resolvePrepTeamRoster(
  scene: PrepSceneModel,
): PrepTeamRoster {
  if (scene.team) {
    return scene.team;
  }
  const ally: PrepTeamMember[] = [];
  const enemy: PrepTeamMember[] = [];
  for (let index = 0; index < (scene.tokens ?? []).length; index += 1) {
    const token = scene.tokens![index];
    const member: PrepTeamMember = Object.freeze({
      id: `${token.side}_token_${index}`,
      kind: token.kind ?? "unit",
      glyph: token.glyph,
      name: token.glyph,
      status: token.side === "ally" ? "on_field" : "pending_entry",
    });
    if (token.side === "ally") {
      ally.push(member);
    } else {
      enemy.push(member);
    }
  }
  return Object.freeze({
    ally: Object.freeze(ally),
    enemy: Object.freeze(enemy),
  });
}

function makeRect(x: number, y: number, width: number, height: number): Rect {
  return Object.freeze({ x, y, width, height });
}

function clampRectCenterHit(
  rect: Rect,
  size: number,
  maxWidth: number,
  maxHeight: number,
): Rect {
  const x = clamp(
    rect.x + rect.width / 2 - size / 2,
    0,
    Math.max(0, maxWidth - size),
  );
  const y = clamp(
    rect.y + rect.height / 2 - size / 2,
    0,
    Math.max(0, maxHeight - size),
  );
  return makeRect(x, y, Math.min(size, maxWidth), Math.min(size, maxHeight));
}

function computePrepTeamSideLayout(
  layout: PrepLayout,
  side: PrepTeamSide,
  members: readonly PrepTeamMember[],
  collapsed: boolean,
): PrepTeamSideLayout {
  const gap = 6;
  const regionTop =
    Math.max(
      layout.fieldRect.y,
      layout.enemyWallBandRect.y + layout.enemyWallBandRect.height,
    ) + gap;
  const regionBottom =
    Math.min(layout.farmRect.y, layout.allyWallBandRect.y) - gap;
  const railX =
    side === "ally"
      ? layout.fieldRect.x + layout.fieldRect.width - 4 - PREP_TEAM_RAIL_WIDTH
      : layout.fieldRect.x + 4;
  const headerY =
    side === "ally"
      ? regionBottom - PREP_TEAM_HEADER_VISUAL
      : regionTop;
  const headerRect = makeRect(
    railX,
    headerY,
    PREP_TEAM_RAIL_WIDTH,
    PREP_TEAM_HEADER_VISUAL,
  );
  const headerHitRect = clampRectCenterHit(
    headerRect,
    PREP_TEAM_TOUCH_SIZE,
    layout.width,
    layout.height,
  );

  let itemZoneTop = regionTop;
  let itemZoneBottom = regionBottom;
  if (side === "ally") {
    itemZoneBottom = headerY - gap;
  } else {
    itemZoneTop = headerY + PREP_TEAM_HEADER_VISUAL + gap;
  }

  const total = members.length;
  const visibleCount = collapsed
    ? 0
    : Math.min(total, PREP_TEAM_COLLAPSED_LIMIT);
  const overflowCount = Math.max(0, total - PREP_TEAM_COLLAPSED_LIMIT);
  const more = overflowCount > 0;
  const moreText = more ? `+${overflowCount}` : null;

  let zoomButtonRect: Rect | null = null;
  let zoomHitRect: Rect | null = null;
  if (!collapsed && more) {
    if (side === "enemy") {
      zoomButtonRect = makeRect(
        railX,
        itemZoneBottom - PREP_TEAM_ZOOM_BUTTON_HEIGHT,
        PREP_TEAM_RAIL_WIDTH,
        PREP_TEAM_ZOOM_BUTTON_HEIGHT,
      );
      itemZoneBottom -= PREP_TEAM_ZOOM_BUTTON_HEIGHT + gap;
    } else {
      zoomButtonRect = makeRect(
        railX,
        itemZoneTop,
        PREP_TEAM_RAIL_WIDTH,
        PREP_TEAM_ZOOM_BUTTON_HEIGHT,
      );
      itemZoneTop += PREP_TEAM_ZOOM_BUTTON_HEIGHT + gap;
    }
    zoomHitRect = clampRectCenterHit(
      zoomButtonRect,
      PREP_TEAM_TOUCH_SIZE,
      layout.width,
      layout.height,
    );
  }

  const itemZoneRect = makeRect(
    railX,
    itemZoneTop,
    PREP_TEAM_RAIL_WIDTH,
    Math.max(0, itemZoneBottom - itemZoneTop),
  );
  const items: PrepTeamItemLayout[] = [];
  if (visibleCount > 0) {
    const itemGap = 3;
    const available = Math.max(0, itemZoneBottom - itemZoneTop);
    const itemHeight = Math.max(
      18,
      Math.min(
        44,
        Math.floor(
          (available - itemGap * (visibleCount - 1)) / visibleCount,
        ),
      ),
    );
    for (let index = 0; index < visibleCount; index += 1) {
      const y =
        side === "enemy"
          ? itemZoneTop + index * (itemHeight + itemGap)
          : itemZoneBottom - itemHeight - index * (itemHeight + itemGap);
      items.push(
        Object.freeze({
          index,
          rect: makeRect(railX, y, PREP_TEAM_RAIL_WIDTH, itemHeight),
          member: members[index]!,
        }),
      );
    }
  }

  const railTop = Math.min(
    headerRect.y,
    ...items.map((item) => item.rect.y),
    zoomButtonRect ? zoomButtonRect.y : headerRect.y,
  );
  const railBottom = Math.max(
    headerRect.y + headerRect.height,
    ...items.map((item) => item.rect.y + item.rect.height),
    zoomButtonRect ? zoomButtonRect.y + zoomButtonRect.height : headerRect.y + headerRect.height,
  );
  const railRect = makeRect(
    railX,
    railTop,
    PREP_TEAM_RAIL_WIDTH,
    Math.max(0, railBottom - railTop),
  );

  return Object.freeze({
    side,
    collapsed,
    label: side === "ally" ? "我" : "敌",
    countText: String(total),
    railRect,
    headerRect,
    headerHitRect,
    itemZoneRect,
    items: Object.freeze(items),
    total,
    visibleCount,
    overflowCount,
    more,
    moreText,
    zoomButtonRect,
    zoomHitRect,
    toggleIndicator: collapsed ? "open" : "close",
  });
}

function computePrepTeamZoomLayout(
  layout: PrepLayout,
  side: PrepTeamSide,
  members: readonly PrepTeamMember[],
): PrepTeamZoomLayout {
  const maskRect = makeRect(0, 0, layout.width, layout.height);
  const panelX = 16;
  const panelY = layout.topBarRect.y + layout.topBarRect.height + 12;
  const panelBottom = Math.max(
    panelY + 220,
    layout.opsRect.y - 12,
  );
  const panelRect = makeRect(
    panelX,
    panelY,
    layout.width - panelX * 2,
    panelBottom - panelY,
  );
  const closeVisualSize = 56;
  const closeRect = makeRect(
    panelRect.x + panelRect.width - 12 - closeVisualSize,
    panelRect.y + (64 - closeVisualSize) / 2,
    closeVisualSize,
    closeVisualSize,
  );
  const closeHitRect = clampRectCenterHit(
    closeRect,
    PREP_TEAM_TOUCH_SIZE,
    layout.width,
    layout.height,
  );
  const padding = 12;
  const titleHeight = 64;
  const contentRect = makeRect(
    panelRect.x + padding,
    panelRect.y + titleHeight,
    panelRect.width - padding * 2,
    Math.max(0, panelRect.height - titleHeight - padding),
  );
  const columns = PREP_TEAM_ZOOM_COLUMNS;
  const colGap = 4;
  const rowGap = 6;
  const cellWidth = Math.max(
    24,
    Math.floor(
      (contentRect.width - colGap * (columns - 1)) / columns,
    ),
  );
  const rowCount = Math.ceil(members.length / columns);
  const cellHeight =
    rowCount > 0
      ? Math.max(
          20,
          Math.min(
            72,
            Math.floor(
              (contentRect.height - rowGap * (rowCount - 1)) / rowCount,
            ),
          ),
        )
      : 72;
  const rows: PrepTeamItemLayout[][] = [];
  const items: PrepTeamItemLayout[] = [];
  for (let rowIndex = 0; rowIndex < rowCount; rowIndex += 1) {
    const row: PrepTeamItemLayout[] = [];
    const y =
      side === "enemy"
        ? contentRect.y + rowIndex * (cellHeight + rowGap)
        : contentRect.y +
          contentRect.height -
          cellHeight -
          rowIndex * (cellHeight + rowGap);
    for (let column = 0; column < columns; column += 1) {
      const index = rowIndex * columns + column;
      const member = members[index];
      if (!member) continue;
      const item: PrepTeamItemLayout = Object.freeze({
        index,
        rect: makeRect(
          contentRect.x + column * (cellWidth + colGap),
          y,
          cellWidth,
          cellHeight,
        ),
        member,
      });
      row.push(item);
      items.push(item);
    }
    rows.push(row);
  }

  return Object.freeze({
    side,
    title:
      (side === "ally" ? PREP_TEAM_ALLY_TITLE : PREP_TEAM_ENEMY_TITLE) +
      ` · ${members.length}`,
    hint: side === "ally" ? PREP_TEAM_ALLY_HINT : PREP_TEAM_ENEMY_HINT,
    maskRect,
    panelRect,
    contentRect,
    closeRect,
    closeHitRect,
    rows: Object.freeze(rows.map((row) => Object.freeze(row))),
    items: Object.freeze(items),
    cellWidth,
    cellHeight,
  });
}

export function computePrepTeamBarsLayout(
  _theme: UiTheme,
  layout: PrepLayout,
  scene: PrepSceneModel,
  state: PrepTeamUIState = {},
): PrepTeamBarsLayout {
  const roster = resolvePrepTeamRoster(scene);
  const allyCollapsed = state.allyCollapsed === true;
  const enemyCollapsed = state.enemyCollapsed === true;
  const zoomSide =
    state.zoom === "ally" || state.zoom === "enemy" ? state.zoom : null;
  const ally = computePrepTeamSideLayout(
    layout,
    "ally",
    roster.ally,
    allyCollapsed,
  );
  const enemy = computePrepTeamSideLayout(
    layout,
    "enemy",
    roster.enemy,
    enemyCollapsed,
  );
  const zoom =
    zoomSide === null
      ? null
      : computePrepTeamZoomLayout(
          layout,
          zoomSide,
          zoomSide === "ally" ? roster.ally : roster.enemy,
        );
  return Object.freeze({ ally, enemy, zoom });
}

function pointInPrepTeamBarVisual(
  bars: PrepTeamBarsLayout,
  x: number,
  y: number,
): boolean {
  for (const side of [bars.ally, bars.enemy]) {
    if (pointInRect(side.railRect, x, y)) return true;
    if (pointInRect(side.headerHitRect, x, y)) return true;
    if (side.zoomHitRect && pointInRect(side.zoomHitRect, x, y)) return true;
  }
  return false;
}

export function isPrepTeamBarPoint(
  bars: PrepTeamBarsLayout,
  x: number,
  y: number,
): boolean {
  return pointInPrepTeamBarVisual(bars, x, y);
}

export interface PrepCardVisual {
  readonly empty: boolean;
  readonly fill: string | null;
  readonly borderColor: string;
  readonly borderWidth: number;
  readonly dashed: boolean;
  readonly glyphColor: string;
  readonly stateTextColor: string;
  readonly badgeText: string | null;
  readonly badgePosition: "left" | "right" | null;
  readonly lifted: boolean;
  readonly typeBarColor: string | null;
  readonly dimAlpha: number;
  readonly showSpinner: boolean;
}

export function resolvePrepCardVisual(
  theme: UiTheme,
  card: PrepCardModel | null,
  selected = false,
): PrepCardVisual {
  if (card === null) {
    return Object.freeze({
      empty: true,
      fill: null,
      borderColor: token(theme, "line/soft"),
      borderWidth: theme.stroke.l2,
      dashed: true,
      glyphColor: token(theme, "text/disabled"),
      stateTextColor: token(theme, "text/disabled"),
      badgeText: null,
      badgePosition: null,
      lifted: false,
      typeBarColor: null,
      dimAlpha: 1,
      showSpinner: false,
    });
  }
  const isSelected = selected || card.selected === true;
  const state = card.state;
  const ready = state === "ready" || state === "fused";
  const pending = state === "pending";
  const swapping = state === "swapping";
  const foodShort = state === "food_short";
  const typeBarColor =
    card.kind === "general"
      ? token(theme, "bar/general")
      : card.kind === "farmer"
        ? token(theme, "bar/farmer")
        : token(theme, "bar/bronze");

  let fill: string;
  let borderColor: string;
  let borderWidth: number;
  let dashed = false;
  let glyphColor: string;
  let stateTextColor: string;
  let dimAlpha = 1;

  if (isSelected) {
    fill = token(theme, "bg/selected");
    borderColor = token(theme, "action/primary");
    borderWidth = theme.stroke.selected;
    glyphColor = token(theme, "text/primary");
    stateTextColor = token(theme, "text/secondary");
  } else if (ready) {
    fill = token(theme, "bg/raised2");
    borderColor = token(theme, "action/primary");
    borderWidth = theme.stroke.l2;
    glyphColor = token(theme, "action/primary");
    stateTextColor = token(theme, "action/primary");
  } else if (pending) {
    fill = token(theme, "bg/raised");
    borderColor = token(theme, "line/soft");
    borderWidth = theme.stroke.l2;
    glyphColor = token(theme, "text/primary");
    stateTextColor = token(theme, "text/secondary");
  } else if (swapping) {
    fill = token(theme, "bg/raised");
    borderColor = token(theme, "line/strong");
    borderWidth = theme.stroke.l2;
    dashed = true;
    glyphColor = token(theme, "text/disabled");
    stateTextColor = token(theme, "action/primary");
  } else if (foodShort) {
    fill = token(theme, "bg/raised");
    borderColor = token(theme, "line/soft");
    borderWidth = theme.stroke.l2;
    glyphColor = token(theme, "text/secondary");
    stateTextColor = token(theme, "sem/danger");
    dimAlpha = 0.5;
  } else {
    fill = token(theme, "bg/raised2");
    borderColor = token(theme, "line/strong");
    borderWidth = theme.stroke.l2;
    glyphColor = token(theme, "text/primary");
    stateTextColor = token(theme, "text/secondary");
  }

  if (pending) {
    dimAlpha = 0.38;
  }

  let badgeText: string | null = null;
  let badgePosition: "left" | "right" | null = null;
  if (card.badge) {
    badgeText = card.badge;
    badgePosition = "right";
  } else if (state === "fused") {
    badgeText = "已合成";
    badgePosition = "right";
  } else if (state === "new") {
    badgeText = "新";
    badgePosition = "left";
  }

  return Object.freeze({
    empty: false,
    fill,
    borderColor,
    borderWidth,
    dashed,
    glyphColor,
    stateTextColor,
    badgeText,
    badgePosition,
    lifted: swapping,
    typeBarColor,
    dimAlpha,
    showSpinner: swapping,
  });
}

function fitFontSize(
  text: string,
  baseSize: number,
  maxWidth: number,
  minSize = 12,
): number {
  let size = baseSize;
  while (size > minSize && estimateTextWidth(text, size) > maxWidth) {
    size -= 1;
  }
  return size;
}

interface PathCapableContext extends PlatformCanvas2DContext {
  moveTo?: (x: number, y: number) => void;
  lineTo?: (x: number, y: number) => void;
  closePath?: () => void;
}

function drawHexPolygon(
  context: PlatformCanvas2DContext,
  centerX: number,
  centerY: number,
  radius: number,
  fill: string,
): void {
  const pathContext = context as PathCapableContext;
  if (
    typeof pathContext.moveTo === "function" &&
    typeof pathContext.lineTo === "function" &&
    typeof pathContext.closePath === "function"
  ) {
    context.save();
    context.beginPath();
    for (let index = 0; index < 6; index += 1) {
      const angle = (Math.PI / 180) * (60 * index - 90);
      const x = centerX + radius * Math.cos(angle);
      const y = centerY + radius * Math.sin(angle);
      if (index === 0) {
        pathContext.moveTo(x, y);
      } else {
        pathContext.lineTo(x, y);
      }
    }
    pathContext.closePath();
    context.fillStyle = fill;
    context.fill();
    context.restore();
    return;
  }
  // Fallback for minimal contexts without polygon paths.
  fillRoundedRect(
    context,
    centerX - radius * 0.86,
    centerY - radius * 0.86,
    radius * 1.72,
    radius * 1.72,
    radius * 0.3,
    fill,
  );
}

export function hexCellCenterInStage(col: number, row: number): {
  readonly x: number;
  readonly y: number;
} {
  const px = pixelFixedToPx(offsetToPixelFixed({ col, row }));
  return { x: px.x, y: px.y };
}

export function tokenCanvasCenter(
  layout: PrepLayout,
  col: number,
  row: number,
): { readonly x: number; readonly y: number } {
  const stagePoint = hexCellCenterInStage(col, row);
  return {
    x: layout.stageRect.x + stagePoint.x * layout.stageScale,
    y: layout.stageRect.y + stagePoint.y * layout.stageScale,
  };
}

export interface PrepMapCamera {
  readonly zoom: number;
  readonly panX: number;
  readonly panY: number;
}

export const PREP_MAP_ZOOM_MIN = 1 as const;
export const PREP_MAP_ZOOM_MAX = 3 as const;
export const PREP_MAP_ZOOM_DEFAULT = 1 as const;

export function computePrepDefaultMapCamera(_layout?: PrepLayout | null): PrepMapCamera {
  return Object.freeze({
    zoom: PREP_MAP_ZOOM_DEFAULT,
    panX: 0,
    panY: 0,
  });
}

export function clampPrepMapPan(
  layout: PrepLayout,
  zoom: number,
  panX: number,
  panY: number,
): { readonly panX: number; readonly panY: number } {
  const scale = layout.stageScale;
  const mapWidth = PREP_STAGE_LOGICAL_WIDTH * scale * zoom;
  const mapHeight = PREP_STAGE_LOGICAL_HEIGHT * scale * zoom;
  const viewportWidth = layout.fieldRect.width;
  const viewportHeight = Math.max(
    0,
    layout.fieldRect.height - PREP_FARM_ROW_HEIGHT,
  );
  const maxPanX = Math.max(0, (mapWidth - viewportWidth) / 2);
  const maxPanY = Math.max(0, (mapHeight - viewportHeight) / 2);
  const clampedX = maxPanX <= 0 ? 0 : clamp(panX, -maxPanX, maxPanX);
  const clampedY = maxPanY <= 0 ? 0 : clamp(panY, -maxPanY, maxPanY);
  return Object.freeze({
    panX: clampedX === 0 ? 0 : clampedX,
    panY: clampedY === 0 ? 0 : clampedY,
  });
}

export function resolvePrepMapCamera(
  layout: PrepLayout,
  camera?: PrepMapCamera | null,
): PrepMapCamera {
  if (
    !camera ||
    typeof camera.zoom !== "number" ||
    !Number.isFinite(camera.zoom)
  ) {
    return computePrepDefaultMapCamera(layout);
  }
  const zoom = clamp(camera.zoom, PREP_MAP_ZOOM_MIN, PREP_MAP_ZOOM_MAX);
  const rawPanX = Number.isFinite(camera.panX) ? camera.panX : 0;
  const rawPanY = Number.isFinite(camera.panY) ? camera.panY : 0;
  return Object.freeze({
    zoom,
    panX: rawPanX,
    panY: rawPanY,
  });
}

export const PREP_INTRO_HANDOFF_MS = 480 as const;

export function computePrepEntryFocusCamera(
  layout: PrepLayout,
): PrepMapCamera {
  const zoom = Math.min(2, PREP_MAP_ZOOM_MAX);
  const entry = zhexiaMap.entryCell("ally");
  const center = hexCellCenterInStage(entry.col, entry.row);
  const scale = layout.stageScale;
  const stageWidth = PREP_STAGE_LOGICAL_WIDTH * scale;
  const stageHeight = PREP_STAGE_LOGICAL_HEIGHT * scale;
  const baseX =
    layout.stageRect.x + layout.stageRect.width / 2 +
    (center.x * scale - stageWidth / 2) * zoom;
  const baseY =
    layout.stageRect.y + layout.stageRect.height / 2 +
    (center.y * scale - stageHeight / 2) * zoom;
  const viewportWidth = layout.fieldRect.width;
  const viewportHeight = Math.max(
    0,
    layout.fieldRect.height - PREP_FARM_ROW_HEIGHT,
  );
  const targetX = layout.fieldRect.x + viewportWidth / 2;
  const targetY = layout.fieldRect.y + viewportHeight / 2;
  const bounded = clampPrepMapPan(
    layout,
    zoom,
    targetX - baseX,
    targetY - baseY,
  );
  return Object.freeze({ zoom, panX: bounded.panX, panY: bounded.panY });
}

export function prepCameraStagePoint(
  layout: PrepLayout,
  camera: PrepMapCamera,
  stagePoint: { readonly x: number; readonly y: number },
): { readonly x: number; readonly y: number } {
  const scale = layout.stageScale;
  const baseX =
    stagePoint.x * scale - (PREP_STAGE_LOGICAL_WIDTH * scale) / 2;
  const baseY =
    stagePoint.y * scale - (PREP_STAGE_LOGICAL_HEIGHT * scale) / 2;
  return {
    x: layout.stageRect.x + layout.stageRect.width / 2 + baseX * camera.zoom + camera.panX,
    y: layout.stageRect.y + layout.stageRect.height / 2 + baseY * camera.zoom + camera.panY,
  };
}

function drawPrepBattlefield(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: PrepLayout,
  scene: PrepSceneModel,
  cameraInput?: PrepMapCamera | null,
): void {
  const field = layout.fieldRect;
  fillRoundedRect(
    context,
    field.x,
    field.y,
    field.width,
    field.height,
    0,
    token(theme, "bg/raised2"),
  );
  strokeRoundedRect(
    context,
    field.x,
    field.y,
    field.width,
    field.height,
    0,
    token(theme, "line/strong"),
    theme.stroke.l1,
  );

  const scale = layout.stageScale;
  const camera = resolvePrepMapCamera(layout, cameraInput);
  const cameraScale = scale * camera.zoom;
  const plainFill = token(theme, "bg/base");
  const wallFill = token(theme, "line/strong");
  const mountainFill = token(theme, "text/disabled");
  const mapViewport: Rect = Object.freeze({
    x: field.x,
    y: field.y,
    width: field.width,
    height: Math.max(0, field.height - PREP_FARM_ROW_HEIGHT),
  });
  const clipContext = context as PlatformCanvas2DContext & {
    rect?: (x: number, y: number, width: number, height: number) => void;
    clip?: () => void;
  };
  const canClip =
    typeof clipContext.rect === "function" &&
    typeof clipContext.clip === "function";
  if (canClip) {
    context.save();
    context.beginPath();
    clipContext.rect!(
      mapViewport.x,
      mapViewport.y,
      mapViewport.width,
      mapViewport.height,
    );
    clipContext.clip!();
  }

  // Static frame: cells are filled without grid outlines (UI-AC-122).
  for (const cell of zhexiaMap.cells) {
    const center = hexCellCenterInStage(cell.col, cell.row);
    const point = prepCameraStagePoint(layout, camera, center);
    let fill: string;
    if (cell.terrain === "wall") {
      fill = wallFill;
    } else if (cell.terrain === "mountain") {
      fill = mountainFill;
    } else if (cell.terrain === "gate") {
      fill =
        cell.region === "enemy_wall"
          ? token(theme, "enemy/red")
          : token(theme, "ally/blue");
    } else {
      fill = plainFill;
    }
    drawHexPolygon(context, point.x, point.y, 18 * cameraScale, fill);
  }
  if (canClip) {
    context.restore();
  }

  // Wall bands overlay row 0-1 / 28-29 with HP value and ratio.
  drawWallBand(
    context,
    theme,
    layout.enemyWallBandRect,
    "敌墙",
    scene.enemyWall,
    "enemy",
    null,
    scale,
  );
  drawWallBand(
    context,
    theme,
    layout.allyWallBandRect,
    "己墙",
    scene.allyWall,
    "ally",
    scene.pendingEntry,
    scale,
  );

  // Tokens: 18 logical px diameter, scaled with the stage (U26) and camera.
  if (canClip) {
    context.save();
    context.beginPath();
    clipContext.rect!(
      mapViewport.x,
      mapViewport.y,
      mapViewport.width,
      mapViewport.height,
    );
    clipContext.clip!();
  }
  for (const marker of scene.tokens ?? []) {
    if (!isOffsetInGrid(marker.col, marker.row)) {
      continue;
    }
    const center = prepCameraStagePoint(
      layout,
      camera,
      hexCellCenterInStage(marker.col, marker.row),
    );
    const radius = 9 * cameraScale;
    const glyphSize = Math.max(8, 11 * cameraScale);
    const isGeneral = marker.kind === "general";
    const color =
      marker.side === "enemy"
        ? token(theme, "enemy/red")
        : token(theme, "ally/blue");
    if (marker.side === "enemy") {
      const side = 18 * cameraScale;
      fillRoundedRect(
        context,
        center.x - side / 2,
        center.y - side / 2,
        side,
        side,
        2,
        color,
      );
    } else if (isGeneral) {
      fillCircle(
        context,
        center.x,
        center.y,
        radius + 2,
        token(theme, "decor/gold"),
      );
      fillCircle(context, center.x, center.y, radius - 0.5, color);
    } else {
      fillCircle(context, center.x, center.y, radius, color);
    }
    drawText(context, marker.glyph, center.x, center.y + 0.5, {
      size: glyphSize,
      color: token(theme, "text/on-primary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
      family: "serif",
    });
    // Every token (general or soldier) shows its HP bar above the figure.
    const barScale = isGeneral ? GENERAL_HP_BAR_SCALE : 1;
    const barWidth = 28 * cameraScale * barScale;
    const barHeight = 5 * cameraScale * barScale;
    const topExtent = radius + (isGeneral ? 2 : 0);
    const bar = computeTokenHpBarAbove(
      center.x,
      center.y,
      topExtent,
      barWidth,
      barHeight,
      3 * cameraScale,
    );
    context.save();
    context.fillStyle = token(theme, "bg/raised");
    context.fillRect(bar.x, bar.y, bar.width, bar.height);
    const ratio = clamp(marker.hpRatio ?? 1, 0, 1);
    if (ratio > 0) {
      context.fillStyle = token(theme, "sem/success");
      context.fillRect(bar.x, bar.y, bar.width * ratio, bar.height);
    }
    context.restore();
    strokeRoundedRect(
      context,
      bar.x,
      bar.y,
      bar.width,
      bar.height,
      0,
      token(theme, "text/primary"),
      1,
    );
  }
  if (canClip) {
    context.restore();
  }
}

function drawWallBand(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  rect: Rect,
  label: string,
  wall: PrepWallModel,
  side: "ally" | "enemy",
  pendingEntry: number | null,
  scale: number,
): void {
  const borderColor =
    side === "enemy"
      ? token(theme, "enemy/red")
      : token(theme, "ally/blue");
  fillRoundedRect(
    context,
    rect.x,
    rect.y,
    rect.width,
    rect.height,
    4 * scale,
    token(theme, "bg/base"),
  );
  strokeRoundedRect(
    context,
    rect.x,
    rect.y,
    rect.width,
    rect.height,
    4 * scale,
    borderColor,
    Math.max(1, theme.stroke.l1),
  );

  const innerPad = 10 * scale;
  const gap = 8 * scale;
  const labelSize = 24 * scale;
  const valueSize = 26 * scale;
  const pctSize = 22 * scale;
  const waitSize = 22 * scale;
  const valueText = String(Math.max(0, Math.round(wall.hp)));
  const ratio =
    wall.maxHp > 0 ? clamp(wall.hp / wall.maxHp, 0, 1) : 0;
  const pctText = `${Math.round(ratio * 100)}%`;
  const waitText = pendingEntry === null ? "" : `待入场 ${pendingEntry}`;
  const labelWidth = estimateTextWidth(label, labelSize);
  const valueWidth = estimateTextWidth(valueText, valueSize);
  const pctWidth = estimateTextWidth(pctText, pctSize);
  const waitWidth = pendingEntry === null ? 0 : estimateTextWidth(waitText, waitSize);
  const centerY = rect.y + rect.height / 2;
  let cursor = rect.x + innerPad;
  drawText(context, label, cursor, centerY, {
    size: labelSize,
    color: token(theme, "text/primary"),
    align: "left",
    baseline: "middle",
  });
  cursor += labelWidth + 4 * scale;
  drawText(context, valueText, cursor, centerY, {
    size: valueSize,
    color: token(theme, "text/primary"),
    weight: "bold",
    align: "left",
    baseline: "middle",
  });
  cursor += valueWidth + gap;

  let rightCursor = rect.x + rect.width - innerPad;
  if (pendingEntry !== null) {
    drawText(context, waitText, rightCursor, centerY, {
      size: waitSize,
      color: token(theme, "text/secondary"),
      align: "right",
      baseline: "middle",
    });
    rightCursor -= waitWidth + gap;
  }
  drawText(context, pctText, rightCursor, centerY, {
    size: pctSize,
    color: token(theme, "text/primary"),
    weight: "bold",
    align: "right",
    baseline: "middle",
  });
  rightCursor -= pctWidth + gap;

  const trackX = cursor;
  const trackWidth = Math.max(20, rightCursor - cursor);
  const trackHeight = 16 * scale;
  const trackY = centerY - trackHeight / 2;
  fillRoundedRect(
    context,
    trackX,
    trackY,
    trackWidth,
    trackHeight,
    2,
    token(theme, "bg/raised2"),
  );
  if (ratio > 0) {
    fillRoundedRect(
      context,
      trackX,
      trackY,
      trackWidth * ratio,
      trackHeight,
      2,
      borderColor,
    );
  }
  strokeRoundedRect(
    context,
    trackX,
    trackY,
    trackWidth,
    trackHeight,
    2,
    token(theme, "line/strong"),
    theme.stroke.l1,
  );
}

function drawPrepFarmRow(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: PrepLayout,
  scene: PrepSceneModel,
): void {
  const farm = layout.farmRect;
  fillRoundedRect(
    context,
    farm.x,
    farm.y,
    farm.width,
    farm.height,
    0,
    token(theme, "bg/raised"),
  );
  context.save();
  context.fillStyle = token(theme, "line/strong");
  context.fillRect(farm.x, farm.y, farm.width, theme.stroke.l2);
  context.restore();

  for (let index = 0; index < scene.farmSlots.length; index += 1) {
    const rect = layout.farmSlotRects[index];
    if (!rect) {
      continue;
    }
    drawFarmSlot(context, theme, rect, scene.farmSlots[index]);
  }

  // Yield pill at the top-right corner; no "屯田 n/4" label text.
  const pill = layout.farmYieldPillRect;
  fillRoundedRect(
    context,
    pill.x,
    pill.y,
    pill.width,
    pill.height,
    pill.height / 2,
    token(theme, "bg/raised"),
  );
  strokeRoundedRect(
    context,
    pill.x,
    pill.y,
    pill.width,
    pill.height,
    pill.height / 2,
    token(theme, "line/strong"),
    theme.stroke.l1,
  );
  const pillFont = theme.typography.caption;
  const prefix = "每回合 ";
  const valueText = `+${layout.farmYieldCount}`;
  const suffix = " 粮";
  const fullText = `${prefix}${valueText}${suffix}`;
  const prefixWidth = estimateTextWidth(prefix, pillFont);
  const totalWidth =
    prefixWidth + estimateTextWidth(valueText, pillFont) + estimateTextWidth(suffix, pillFont);
  const startX = pill.x + (pill.width - totalWidth) / 2;
  const centerY = pill.y + pill.height / 2;
  drawText(context, fullText, startX, centerY, {
    size: pillFont,
    color: token(theme, "text/secondary"),
    align: "left",
    baseline: "middle",
  });
  drawText(context, valueText, startX + prefixWidth, centerY, {
    size: pillFont,
    color: token(theme, "sem/success"),
    weight: "bold",
    align: "left",
    baseline: "middle",
  });
}

function drawFarmSlot(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  rect: Rect,
  slot: PrepFarmSlotModel,
): void {
  const radius = theme.radius.panel;
  if (slot.state === "empty") {
    drawDashedRect(
      context,
      rect.x,
      rect.y,
      rect.width,
      rect.height,
      token(theme, "line/soft"),
      theme.stroke.l2,
      10,
      6,
    );
    drawText(
      context,
      "＋",
      rect.x + rect.width / 2,
      rect.y + 34,
      {
        size: theme.typography.body,
        color: token(theme, "text/disabled"),
        align: "center",
        baseline: "middle",
        family: "serif",
      },
    );
    drawText(
      context,
      "招农",
      rect.x + rect.width / 2,
      rect.y + 66,
      {
        size: theme.typography.caption,
        color: token(theme, "text/disabled"),
        align: "center",
        baseline: "middle",
      },
    );
    return;
  }

  if (slot.state === "short_gold") {
    fillRoundedRect(
      context,
      rect.x,
      rect.y,
      rect.width,
      rect.height,
      radius,
      token(theme, "bg/raised"),
    );
    strokeRoundedRect(
      context,
      rect.x,
      rect.y,
      rect.width,
      rect.height,
      radius,
      token(theme, "line/soft"),
      theme.stroke.l2,
    );
    drawText(
      context,
      "＋",
      rect.x + rect.width / 2,
      rect.y + 34,
      {
        size: theme.typography.body,
        color: token(theme, "text/disabled"),
        align: "center",
        baseline: "middle",
        family: "serif",
      },
    );
    drawText(
      context,
      `缺${Math.max(0, slot.shortfall)}金`,
      rect.x + rect.width / 2,
      rect.y + 66,
      {
        size: theme.typography.caption,
        color: token(theme, "sem/danger"),
        weight: "bold",
        align: "center",
        baseline: "middle",
      },
    );
    return;
  }

  const producing = slot.state === "producing";
  const progress = normalizeProgress(slot.progress);
  const borderColor = producing
    ? token(theme, "sem/success")
    : token(theme, "line/strong");
  fillRoundedRect(
    context,
    rect.x,
    rect.y,
    rect.width,
    rect.height,
    radius,
    token(theme, "bg/raised2"),
  );
  strokeRoundedRect(
    context,
    rect.x,
    rect.y,
    rect.width,
    rect.height,
    radius,
    borderColor,
    Math.max(1, theme.stroke.l1),
  );
  drawText(
    context,
    producing ? "禾" : "苗",
    rect.x + rect.width / 2,
    rect.y + 32,
    {
      size: theme.typography.body,
      color: producing
        ? token(theme, "sem/success")
        : token(theme, "text/secondary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
      family: "serif",
    },
  );
  drawText(
    context,
    producing ? "产粮中" : "开垦中",
    rect.x + rect.width / 2,
    rect.y + 61,
    {
      size: fitFontSize(
        producing ? "产粮中" : "开垦中",
        theme.typography.micro,
        rect.width - 8,
      ),
      color: producing
        ? token(theme, "sem/success")
        : token(theme, "text/secondary"),
      align: "center",
      baseline: "middle",
    },
  );
  const barX = rect.x + 8;
  const barY = rect.y + 76;
  const barWidth = Math.max(10, rect.width - 16);
  const barHeight = 8;
  fillRoundedRect(
    context,
    barX,
    barY,
    barWidth,
    barHeight,
    2,
    token(theme, "bg/base"),
  );
  strokeRoundedRect(
    context,
    barX,
    barY,
    barWidth,
    barHeight,
    2,
    token(theme, "line/soft"),
    theme.stroke.l1,
  );
  if (progress > 0) {
    fillRoundedRect(
      context,
      barX + 1,
      barY + 1,
      (barWidth - 2) * progress,
      barHeight - 2,
      1,
      producing ? token(theme, "sem/success") : token(theme, "sem/warning"),
    );
  }
}

function drawTopBar(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: PrepLayout,
  scene: PrepSceneModel,
): void {
  const bar = layout.topBarRect;
  fillRoundedRect(
    context,
    bar.x,
    bar.y,
    bar.width,
    bar.height,
    0,
    token(theme, "bg/raised"),
  );
  context.save();
  context.fillStyle = token(theme, "line/strong");
  context.fillRect(bar.x, bar.y + bar.height - theme.stroke.l2, bar.width, theme.stroke.l2);
  context.restore();

  drawButton(context, theme, {
    id: "prep-back",
    rect: layout.backRect,
    label: PREP_BACK_LABEL,
    variant: "icon",
  });
  drawButton(context, theme, {
    id: "prep-tech",
    rect: layout.techRect,
    label: PREP_TECH_LABEL,
    variant: "icon",
  });
  drawButton(context, theme, {
    id: "prep-settings",
    rect: layout.settingsRect,
    label: PREP_SETTINGS_LABEL,
    variant: "icon",
  });
  drawButton(context, theme, {
    id: "prep-rules",
    rect: layout.rulesButton,
    label: PREP_RULES_LABEL,
    variant: "icon",
  });

  const chip = layout.statusChipRect;
  fillRoundedRect(
    context,
    chip.x,
    chip.y,
    chip.width,
    chip.height,
    chip.height / 2,
    token(theme, "bg/raised2"),
  );
  strokeRoundedRect(
    context,
    chip.x,
    chip.y,
    chip.width,
    chip.height,
    chip.height / 2,
    token(theme, "line/strong"),
    theme.stroke.l1,
  );
  drawText(
    context,
    layout.statusText,
    chip.x + chip.width / 2,
    chip.y + chip.height / 2,
    {
      size: layout.statusFontSize,
      color: token(theme, "text/secondary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
    },
  );

  const timerColor = layout.timerUrgent
    ? token(theme, "sem/warning")
    : token(theme, "text/primary");
  if (layout.timerUrgent) {
    strokeRoundedRect(
      context,
      layout.timerRect.x,
      layout.timerRect.y,
      layout.timerRect.width,
      layout.timerRect.height,
      theme.radius.panel,
      token(theme, "sem/warning"),
      theme.stroke.l2,
    );
  }
  drawText(
    context,
    layout.timerText,
    layout.timerRect.x + layout.timerRect.width - 8,
    layout.timerRect.y + layout.timerRect.height / 2,
    {
      size: layout.timerFontSize,
      color: timerColor,
      weight: "bold",
      align: "right",
      baseline: "middle",
    },
  );
  void scene;
}

function drawPager(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: PrepLayout,
  pageIndex: number,
): void {
  const pager = layout.pager;
  const centerY = pager.rect.y + pager.rect.height / 2;

  const drawCell = (rect: Rect, label: string): void => {
    fillRoundedRect(
      context,
      rect.x,
      rect.y,
      rect.width,
      rect.height,
      theme.radius.panel,
      token(theme, "bg/raised"),
    );
    strokeRoundedRect(
      context,
      rect.x,
      rect.y,
      rect.width,
      rect.height,
      theme.radius.panel,
      token(theme, "line/strong"),
      theme.stroke.l2,
    );
    drawPressTint(context, theme, rect, theme.radius.panel);
    drawText(
      context,
      label,
      rect.x + rect.width / 2,
      rect.y + rect.height / 2,
      {
        size: theme.typography.h3,
        color: token(theme, "text/primary"),
        weight: "bold",
        align: "center",
        baseline: "middle",
      },
    );
  };
  drawCell(pager.prevVisualRect, "‹");
  drawCell(pager.nextVisualRect, "›");

  const gapCenterX = pager.rect.x + pager.rect.width / 2;
  const pageText = `${pageIndex + 1}/${PREP_BARRACKS_PAGE_COUNT}`;
  const pageTextSize = fitFontSize(
    pageText,
    theme.typography.caption,
    PREP_PAGER_VISUAL_GAP - 4,
    14,
  );
  drawText(context, pageText, gapCenterX, centerY - 8, {
    size: pageTextSize,
    color: token(theme, "action/primary"),
    weight: "bold",
    align: "center",
    baseline: "middle",
  });
  const dotRadius = 3.5;
  const dotGap = 10;
  for (let index = 0; index < PREP_BARRACKS_PAGE_COUNT; index += 1) {
    const cx = gapCenterX + (index - (PREP_BARRACKS_PAGE_COUNT - 1) / 2) * dotGap;
    fillCircle(
      context,
      cx,
      centerY + 10,
      dotRadius,
      index === pageIndex
        ? token(theme, "action/primary")
        : token(theme, "line/soft"),
    );
  }
}

function drawPrepCard(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  rect: Rect,
  card: PrepCardModel | null,
  selected: boolean,
): void {
  const visual = resolvePrepCardVisual(theme, card, selected);
  const radius = theme.radius.panel;

  if (visual.empty || card === null) {
    drawDashedRect(
      context,
      rect.x,
      rect.y,
      rect.width,
      rect.height,
      visual.borderColor,
      visual.borderWidth,
      10,
      6,
    );
    drawText(
      context,
      PREP_EMPTY_SLOT_LABEL,
      rect.x + rect.width / 2,
      rect.y + rect.height / 2,
      {
        size: fitFontSize(
          PREP_EMPTY_SLOT_LABEL,
          theme.typography.caption,
          rect.width - 12,
        ),
        color: visual.glyphColor,
        align: "center",
        baseline: "middle",
      },
    );
    return;
  }

  const drawRect: Rect = visual.lifted
    ? Object.freeze({ ...rect, y: rect.y - 4 })
    : rect;

  if (visual.fill !== null) {
    fillRoundedRect(
      context,
      drawRect.x,
      drawRect.y,
      drawRect.width,
      drawRect.height,
      radius,
      visual.fill,
    );
  }
  // Subtle paper texture lines (not information-carrying).
  if (!visual.dashed) {
    context.save();
    context.globalAlpha = 0.22;
    context.fillStyle = token(theme, "line/soft");
    context.fillRect(
      drawRect.x + 8,
      drawRect.y + 18,
      drawRect.width - 16,
      1,
    );
    context.fillRect(
      drawRect.x + 12,
      drawRect.y + 52,
      drawRect.width - 24,
      1,
    );
    context.restore();
  }
  if (visual.dashed) {
    drawDashedRect(
      context,
      drawRect.x,
      drawRect.y,
      drawRect.width,
      drawRect.height,
      visual.borderColor,
      visual.borderWidth,
      10,
      6,
    );
  } else {
    strokeRoundedRect(
      context,
      drawRect.x,
      drawRect.y,
      drawRect.width,
      drawRect.height,
      radius,
      visual.borderColor,
      visual.borderWidth,
    );
  }

  const centerX = drawRect.x + drawRect.width / 2;
  const stateText = card.stateText;
  const hasStateText = typeof stateText === "string" && stateText.length > 0;

  if (visual.showSpinner) {
    drawText(
      context,
      "⟳",
      centerX,
      drawRect.y + 34,
      {
        size: theme.typography.body,
        color: visual.glyphColor,
        weight: "bold",
        align: "center",
        baseline: "middle",
      },
    );
    const text = hasStateText ? stateText : "换字中";
    drawText(
      context,
      text,
      centerX,
      drawRect.y + 66,
      {
        size: fitFontSize(text, theme.typography.micro, drawRect.width - 10),
        color: visual.stateTextColor,
        weight: "bold",
        align: "center",
        baseline: "middle",
      },
    );
    const progress = normalizeProgress(card.swapProgress ?? 0);
    const barX = drawRect.x + 10;
    const barY = drawRect.y + drawRect.height - 20;
    const barWidth = drawRect.width - 20;
    const barHeight = 8;
    fillRoundedRect(
      context,
      barX,
      barY,
      barWidth,
      barHeight,
      2,
      token(theme, "bg/raised2"),
    );
    strokeRoundedRect(
      context,
      barX,
      barY,
      barWidth,
      barHeight,
      2,
      token(theme, "line/strong"),
      theme.stroke.l1,
    );
    if (progress > 0) {
      fillRoundedRect(
        context,
        barX + 1,
        barY + 1,
        (barWidth - 2) * progress,
        barHeight - 2,
        1,
        token(theme, "sem/warning"),
      );
    }
    return;
  }

  if (card.kind === "general") {
    const glyphY = hasStateText
      ? drawRect.y + drawRect.height * 0.4
      : drawRect.y + drawRect.height / 2;
    if (card.dimGlyph) {
      const glyphSize = theme.typography.glyphGeneral;
      const chars = `${card.glyph}${card.dimGlyph}`;
      const totalWidth = estimateTextWidth(card.glyph, glyphSize) +
        estimateTextWidth(card.dimGlyph, glyphSize);
      let cursor = centerX - totalWidth / 2;
      drawText(context, card.glyph, cursor, glyphY, {
        size: glyphSize,
        color: visual.glyphColor,
        weight: "bold",
        align: "left",
        baseline: "middle",
        family: "serif",
      });
      cursor += estimateTextWidth(card.glyph, glyphSize);
      context.save();
      context.globalAlpha = visual.dimAlpha;
      drawText(context, card.dimGlyph, cursor, glyphY, {
        size: glyphSize,
        color: visual.glyphColor,
        weight: "bold",
        align: "left",
        baseline: "middle",
        family: "serif",
      });
      context.restore();
      void chars;
    } else {
      const glyphSize = fitFontSize(
        card.glyph,
        theme.typography.glyphGeneral,
        drawRect.width - 12,
      );
      drawText(context, card.glyph, centerX, glyphY, {
        size: glyphSize,
        color: visual.glyphColor,
        weight: "bold",
        align: "center",
        baseline: "middle",
        family: "serif",
      });
    }
  } else {
    const glyphY = hasStateText
      ? drawRect.y + drawRect.height * 0.4
      : drawRect.y + drawRect.height / 2 - 2;
    const glyphSize = theme.typography.glyphTroop;
    context.save();
    context.globalAlpha = visual.dimAlpha;
    drawText(context, card.glyph, centerX, glyphY, {
      size: glyphSize,
      color: visual.glyphColor,
      weight: "bold",
      align: "center",
      baseline: "middle",
      family: "serif",
    });
    context.restore();
  }

  if (hasStateText) {
    drawText(
      context,
      stateText,
      centerX,
      drawRect.y + drawRect.height - 24,
      {
        size: fitFontSize(
          stateText,
          theme.typography.caption,
          drawRect.width - 10,
          14,
        ),
        color: visual.stateTextColor,
        weight:
          card.state === "ready" || card.state === "fused"
            ? "bold"
            : "normal",
        align: "center",
        baseline: "middle",
      },
    );
  }

  if (visual.typeBarColor) {
    context.save();
    context.fillStyle = visual.typeBarColor;
    context.fillRect(
      drawRect.x + 2,
      drawRect.y + drawRect.height - 4,
      drawRect.width - 4,
      4,
    );
    context.restore();
  }

  if (visual.badgeText) {
    const badgeText = visual.badgeText;
    const isLeft = visual.badgePosition === "left";
    const badgeFont = isLeft ? 16 : 15;
    const padH = 5;
    const badgeHeight = 20;
    const badgeWidth = Math.min(
      drawRect.width - 8,
      Math.ceil(estimateTextWidth(badgeText, badgeFont)) + padH * 2,
    );
    const badgeX = isLeft
      ? drawRect.x + 4
      : drawRect.x + drawRect.width - 4 - badgeWidth;
    const badgeY = drawRect.y + 4;
    if (isLeft) {
      fillRoundedRect(
        context,
        badgeX,
        badgeY,
        badgeWidth,
        badgeHeight,
        badgeHeight / 2,
        token(theme, "sem/success"),
      );
      drawText(
        context,
        badgeText,
        badgeX + badgeWidth / 2,
        badgeY + badgeHeight / 2,
        {
          size: badgeFont,
          color: token(theme, "text/on-primary"),
          weight: "bold",
          align: "center",
          baseline: "middle",
        },
      );
    } else {
      fillRoundedRect(
        context,
        badgeX,
        badgeY,
        badgeWidth,
        badgeHeight,
        badgeHeight / 2,
        token(theme, "bg/raised2"),
      );
      strokeRoundedRect(
        context,
        badgeX,
        badgeY,
        badgeWidth,
        badgeHeight,
        badgeHeight / 2,
        token(theme, "action/primary"),
        theme.stroke.l1,
      );
      drawText(
        context,
        badgeText,
        badgeX + badgeWidth / 2,
        badgeY + badgeHeight / 2,
        {
          size: badgeFont,
          color: token(theme, "action/primary"),
          weight: "bold",
          align: "center",
          baseline: "middle",
        },
      );
    }
  }
}

function drawOps(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: PrepLayout,
  scene: PrepSceneModel,
  pageIndex: number,
): void {
  const ops = layout.opsRect;
  fillRoundedRect(
    context,
    ops.x,
    ops.y,
    ops.width,
    ops.height,
    0,
    token(theme, "bg/raised"),
  );
  context.save();
  context.fillStyle = token(theme, "line/strong");
  context.fillRect(ops.x, ops.y, ops.width, theme.stroke.l2);
  context.restore();

  const locked = (scene.lockState ?? "none") !== "none";
  const recruitCost = scene.recruitCost ?? PREP_RECRUIT_COST_GOLD;
  const goldShort = scene.goldShort ?? scene.gold < recruitCost;
  const goldShortfall = Math.max(0, recruitCost - scene.gold);
  const goldColor = goldShort
    ? token(theme, "sem/danger")
    : token(theme, "text/primary");
  const foodColor = scene.foodShort
    ? token(theme, "sem/danger")
    : token(theme, "text/primary");

  // Title row: gold, food, shortfall, pager.
  const rowCenterY = layout.titleRect.y + 24;
  let cursor = layout.titleRect.x;
  const labelSize = theme.typography.caption;
  const valueSize = theme.typography.body;

  drawText(context, "金", cursor, rowCenterY, {
    size: labelSize,
    color: token(theme, "text/secondary"),
    align: "left",
    baseline: "middle",
  });
  cursor += estimateTextWidth("金", labelSize) + 4;
  drawText(context, String(scene.gold), cursor, rowCenterY, {
    size: valueSize,
    color: goldColor,
    weight: "bold",
    align: "left",
    baseline: "middle",
  });
  cursor += estimateTextWidth(String(scene.gold), valueSize) + 8;
  if (goldShort) {
    const shortText = `还差 ${goldShortfall} 金`;
    drawText(context, shortText, cursor, rowCenterY, {
      size: theme.typography.caption,
      color: token(theme, "sem/danger"),
      weight: "bold",
      align: "left",
      baseline: "middle",
    });
    cursor += estimateTextWidth(shortText, theme.typography.caption) + 12;
  } else {
    cursor += 12;
  }

  drawText(context, "粮", cursor, rowCenterY, {
    size: labelSize,
    color: token(theme, "text/secondary"),
    align: "left",
    baseline: "middle",
  });
  cursor += estimateTextWidth("粮", labelSize) + 4;
  const foodText = `${scene.foodUsed}/${scene.foodCap}`;
  drawText(context, foodText, cursor, rowCenterY, {
    size: valueSize,
    color: foodColor,
    weight: "bold",
    align: "left",
    baseline: "middle",
  });

  drawPager(context, theme, layout, pageIndex);

  // Persistent hint row (R15/R23 U55).
  drawText(context, PREP_HINT_LEFT, layout.hintLeftX, layout.hintY, {
    size: layout.hintFontSize,
    color: token(theme, "text/secondary"),
    align: "left",
    baseline: "middle",
  });
  drawText(context, PREP_HINT_RIGHT, layout.hintRightX, layout.hintY, {
    size: layout.hintFontSize,
    color: token(theme, "text/secondary"),
    align: "right",
    baseline: "middle",
  });

  // Barracks page: 6 cards per page, no peek. Non-empty cards are packed
  // from page 1 onward so page-2 cards automatically fill page-1 holes.
  const selectedSlot = scene.selectedSlot ?? null;
  const display = compactBarracksForDisplay(scene);
  for (let index = 0; index < PREP_BARRACKS_PAGE_SIZE; index += 1) {
    const rect = layout.cardRects[index];
    const displayIndex = pageIndex * PREP_BARRACKS_PAGE_SIZE + index;
    const actualSlot = display.slotIndices[displayIndex];
    const card =
      actualSlot === undefined ? null : (display.cards[displayIndex] ?? null);
    drawPrepCard(
      context,
      theme,
      rect,
      card,
      actualSlot !== undefined && selectedSlot === actualSlot,
    );
    if (!locked) {
      drawPressTint(context, theme, rect, theme.radius.panel);
    }
  }

  // Action row: recruit (wood), lock (only solid primary).
  const recruitHint = goldShort
    ? `${PREP_RECRUIT_COST_HINT} · 还差 ${goldShortfall} 金`
    : PREP_RECRUIT_COST_HINT;
  drawButton(context, theme, {
    id: "prep-recruit",
    rect: layout.recruitButton,
    label: PREP_RECRUIT_LABEL,
    sublabel: recruitHint,
    variant: "secondary",
    state: locked || goldShort ? "disabled" : "normal",
  });
  drawButton(context, theme, {
    id: "prep-lock",
    rect: layout.lockButton,
    label: PREP_LOCK_LABEL,
    variant: "primary",
    state: locked ? "disabled" : "normal",
  });

  if (locked) {
    context.save();
    context.globalAlpha = context.globalAlpha * 0.5;
    context.fillStyle = token(theme, "bg/overlay");
    context.fillRect(ops.x, ops.y, ops.width, ops.height);
    context.restore();
  }
}

function drawNotice(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: PrepLayout,
  notice: PrepNoticeModel,
  scale: number,
): void {
  const maxWidth = LOGICAL_WIDTH - 24 - 28;
  const fontSize = theme.typography.caption;
  const lineHeight = Math.round(fontSize * theme.lineHeight);
  const lines = wrapTextLines(notice.text, fontSize, maxWidth, 2);
  const height = Math.max(44, lines.length * lineHeight + 14);
  const x = 12;
  const y = layout.opsRect.y - 6 - height;
  const width = LOGICAL_WIDTH - 24;
  const toneColor =
    notice.tone === "success"
      ? token(theme, "sem/success")
      : notice.tone === "failure"
        ? token(theme, "sem/danger")
        : notice.tone === "warning"
          ? token(theme, "sem/warning")
          : token(theme, "line/strong");
  fillRoundedRect(
    context,
    x,
    y,
    width,
    height,
    theme.radius.panel,
    token(theme, "bg/raised"),
  );
  strokeRoundedRect(
    context,
    x,
    y,
    width,
    height,
    theme.radius.panel,
    toneColor,
    theme.stroke.l2,
  );
  for (let index = 0; index < lines.length; index += 1) {
    drawText(
      context,
      lines[index],
      x + width / 2,
      y + 7 + lineHeight * index + lineHeight / 2,
      {
        size: fontSize,
        color:
          notice.tone === "failure"
            ? token(theme, "sem/danger")
            : token(theme, "text/primary"),
        weight: notice.tone === "failure" ? "bold" : "normal",
        align: "center",
        baseline: "middle",
      },
    );
  }
  void scale;
}

function drawLockedCover(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: PrepLayout,
): void {
  const rect = layout.lockedCardRect;
  fillRoundedRect(
    context,
    rect.x,
    rect.y,
    rect.width,
    rect.height,
    theme.radius.overlay,
    token(theme, "bg/base"),
  );
  strokeRoundedRect(
    context,
    rect.x,
    rect.y,
    rect.width,
    rect.height,
    theme.radius.overlay,
    token(theme, "line/strong"),
    theme.stroke.l2,
  );
  drawText(
    context,
    layout.lockedTitleText,
    rect.x + rect.width / 2,
    rect.y + 46,
    {
      size: theme.typography.h3,
      color: token(theme, "text/primary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
      family: "serif",
    },
  );
  const messageSize = fitFontSize(
    layout.lockedMessageText,
    theme.typography.body,
    rect.width - 40,
    18,
  );
  drawText(
    context,
    layout.lockedMessageText,
    rect.x + rect.width / 2,
    rect.y + 104,
    {
      size: messageSize,
      color: token(theme, "text/secondary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
    },
  );
  drawText(
    context,
    layout.lockedNoteText,
    rect.x + rect.width / 2,
    rect.y + 152,
    {
      size: theme.typography.caption,
      color: token(theme, "text/disabled"),
      align: "center",
      baseline: "middle",
    },
  );
}

function prepTeamKindColor(theme: UiTheme, kind: PrepTeamMemberKind): string {
  if (kind === "general") return token(theme, "bar/general");
  if (kind === "farmer") return token(theme, "bar/farmer");
  return token(theme, "bar/bronze");
}

function drawPrepTeamItem(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  rect: Rect,
  member: PrepTeamMember,
  side: PrepTeamSide,
  detailed: boolean,
): void {
  const sideColor =
    side === "ally" ? token(theme, "ally/blue") : token(theme, "enemy/red");
  const pending =
    member.status === "pending_entry" || member.status === "awaiting_spawn";
  fillRoundedRect(
    context,
    rect.x,
    rect.y,
    rect.width,
    rect.height,
    theme.radius.panel,
    token(theme, "bg/raised"),
  );
  if (pending) {
    drawDashedRect(
      context,
      rect.x,
      rect.y,
      rect.width,
      rect.height,
      sideColor,
      theme.stroke.l1,
    );
  } else {
    strokeRoundedRect(
      context,
      rect.x,
      rect.y,
      rect.width,
      rect.height,
      theme.radius.panel,
      sideColor,
      theme.stroke.l1,
    );
  }
  const barWidth = Math.max(4, Math.min(6, rect.width * 0.09));
  fillRoundedRect(
    context,
    rect.x + 2,
    rect.y + 2,
    barWidth,
    Math.max(0, rect.height - 4),
    2,
    prepTeamKindColor(theme, member.kind),
  );
  const hasName =
    detailed &&
    typeof member.name === "string" &&
    member.name.length > 0 &&
    member.name !== member.glyph;
  const glyphAreaHeight = hasName ? rect.height * 0.62 : rect.height;
  const glyphSize = Math.max(
    10,
    Math.min(
      rect.height * 0.55,
      rect.width * 0.52,
      hasName ? 26 : 24,
    ),
  );
  drawText(
    context,
    member.glyph,
    rect.x + rect.width / 2 + barWidth * 0.5,
    rect.y + glyphAreaHeight / 2 + (hasName ? 2 : 0),
    {
      size: glyphSize,
      color: token(theme, "text/primary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
      family: "serif",
    },
  );
  if (hasName && rect.height >= 42) {
    const name = member.name!;
    const nameSize = fitFontSize(name, 14, rect.width - 10, 9);
    drawText(
      context,
      name,
      rect.x + rect.width / 2 + barWidth * 0.5,
      rect.y + rect.height - Math.max(10, nameSize * 0.75),
      {
        size: nameSize,
        color: token(theme, "text/secondary"),
        align: "center",
        baseline: "middle",
      },
    );
  }
}

function drawPrepTeamSide(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  side: PrepTeamSideLayout,
): void {
  const sideColor =
    side.side === "ally"
      ? token(theme, "ally/blue")
      : token(theme, "enemy/red");
  const header = side.headerRect;
  fillRoundedRect(
    context,
    header.x,
    header.y,
    header.width,
    header.height,
    theme.radius.overlay,
    token(theme, "bg/raised2"),
  );
  strokeRoundedRect(
    context,
    header.x,
    header.y,
    header.width,
    header.height,
    theme.radius.overlay,
    sideColor,
    theme.stroke.l2,
  );
  drawText(
    context,
    side.label,
    header.x + header.width / 2,
    header.y + header.height * 0.38,
    {
      size: 24,
      color: token(theme, "text/primary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
      family: "serif",
    },
  );
  drawText(
    context,
    side.countText,
    header.x + header.width / 2,
    header.y + header.height * 0.72,
    {
      size: 16,
      color: token(theme, "text/secondary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
    },
  );
  const indicator = side.toggleIndicator === "close" ? "›" : "‹";
  const indicatorGlyph =
    side.side === "ally"
      ? side.toggleIndicator === "close"
        ? "›"
        : "‹"
      : side.toggleIndicator === "close"
        ? "‹"
        : "›";
  void indicator;
  drawText(
    context,
    indicatorGlyph,
    header.x + header.width - 10,
    header.y + 12,
    {
      size: 16,
      color: token(theme, "text/secondary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
    },
  );

  for (const item of side.items) {
    drawPrepTeamItem(context, theme, item.rect, item.member, side.side, false);
  }
  if (side.zoomButtonRect) {
    const button = side.zoomButtonRect;
    fillRoundedRect(
      context,
      button.x,
      button.y,
      button.width,
      button.height,
      theme.radius.panel,
      token(theme, "bg/selected"),
    );
    strokeRoundedRect(
      context,
      button.x,
      button.y,
      button.width,
      button.height,
      theme.radius.panel,
      sideColor,
      theme.stroke.l2,
    );
    drawText(
      context,
      side.moreText ?? "",
      button.x + button.width / 2,
      button.y + button.height * 0.36,
      {
        size: 18,
        color: token(theme, "action/primary"),
        weight: "bold",
        align: "center",
        baseline: "middle",
      },
    );
    drawText(
      context,
      "放大",
      button.x + button.width / 2,
      button.y + button.height * 0.78,
      {
        size: 12,
        color: token(theme, "text/secondary"),
        align: "center",
        baseline: "middle",
      },
    );
  }
}

function drawPrepTeamZoom(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  zoom: PrepTeamZoomLayout,
): void {
  context.save();
  context.globalAlpha = context.globalAlpha * 0.62;
  context.fillStyle = token(theme, "bg/overlay");
  context.fillRect(
    zoom.maskRect.x,
    zoom.maskRect.y,
    zoom.maskRect.width,
    zoom.maskRect.height,
  );
  context.restore();
  const panel = zoom.panelRect;
  const sideColor =
    zoom.side === "ally"
      ? token(theme, "ally/blue")
      : token(theme, "enemy/red");
  fillRoundedRect(
    context,
    panel.x,
    panel.y,
    panel.width,
    panel.height,
    theme.radius.overlay,
    token(theme, "bg/base"),
  );
  strokeRoundedRect(
    context,
    panel.x,
    panel.y,
    panel.width,
    panel.height,
    theme.radius.overlay,
    sideColor,
    theme.stroke.l2,
  );
  drawText(context, zoom.title, panel.x + 16, panel.y + 24, {
    size: 24,
    color: token(theme, "text/primary"),
    weight: "bold",
    align: "left",
    baseline: "middle",
    family: "serif",
  });
  drawText(context, zoom.hint, panel.x + 16, panel.y + 48, {
    size: 14,
    color: token(theme, "text/secondary"),
    align: "left",
    baseline: "middle",
  });
  const close = zoom.closeRect;
  fillRoundedRect(
    context,
    close.x,
    close.y,
    close.width,
    close.height,
    theme.radius.panel,
    token(theme, "bg/raised"),
  );
  strokeRoundedRect(
    context,
    close.x,
    close.y,
    close.width,
    close.height,
    theme.radius.panel,
    token(theme, "line/strong"),
    theme.stroke.l2,
  );
  drawText(
    context,
    "关闭",
    close.x + close.width / 2,
    close.y + close.height / 2,
    {
      size: 18,
      color: token(theme, "text/primary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
    },
  );
  if (zoom.items.length === 0) {
    drawText(
      context,
      PREP_TEAM_EMPTY_LABEL,
      zoom.contentRect.x + zoom.contentRect.width / 2,
      zoom.contentRect.y + zoom.contentRect.height / 2,
      {
        size: 22,
        color: token(theme, "text/disabled"),
        align: "center",
        baseline: "middle",
      },
    );
    return;
  }
  for (const item of zoom.items) {
    drawPrepTeamItem(
      context,
      theme,
      item.rect,
      item.member,
      zoom.side,
      true,
    );
  }
}

export function drawPrepTeamBars(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  bars: PrepTeamBarsLayout,
): void {
  drawPrepTeamSide(context, theme, bars.enemy);
  drawPrepTeamSide(context, theme, bars.ally);
  if (bars.zoom) {
    drawPrepTeamZoom(context, theme, bars.zoom);
  }
}

export function computePrepDrawerOffsets(
  layout: PrepLayout,
  progress: number,
): { readonly topOffset: number; readonly bottomOffset: number } {
  const clamped = clamp(progress, 0, 1);
  const eased = 1 - Math.pow(1 - clamped, 3);
  const topHidden = layout.topBarRect.y + layout.topBarRect.height + 16;
  const bottomHidden = layout.height - layout.farmRect.y + 16;
  const remaining = 1 - eased;
  return {
    topOffset: remaining === 0 ? 0 : -topHidden * remaining,
    bottomOffset: remaining === 0 ? 0 : bottomHidden * remaining,
  };
}

function drawWithVerticalOffset(
  context: PlatformCanvas2DContext,
  offsetY: number,
  draw: () => void,
): void {
  if (
    Math.abs(offsetY) < 0.01 ||
    typeof context.translate !== "function"
  ) {
    draw();
    return;
  }
  context.save();
  context.translate(0, offsetY);
  draw();
  context.restore();
}

export function drawPrep(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: PrepLayout,
  scene: PrepSceneModel,
  pageIndex: number,
  mapCamera?: PrepMapCamera | null,
  drawerProgress = 1,
  teamBars?: PrepTeamBarsLayout | null,
): void {
  context.save();
  context.fillStyle = token(theme, "bg/base");
  context.fillRect(0, 0, LOGICAL_WIDTH, layout.height);
  context.restore();

  drawPrepBattlefield(context, theme, layout, scene, mapCamera);

  const offsets = computePrepDrawerOffsets(
    layout,
    theme.preferences.reducedMotion ? 1 : drawerProgress,
  );
  drawWithVerticalOffset(context, offsets.topOffset, () => {
    drawTopBar(context, theme, layout, scene);
  });
  drawWithVerticalOffset(context, offsets.bottomOffset, () => {
    drawPrepFarmRow(context, theme, layout, scene);
    drawOps(context, theme, layout, scene, pageIndex);
  });

  const lockState = scene.lockState ?? "none";
  if (lockState !== "none") {
    drawLockedCover(context, theme, layout);
  }
  drawPrepTeamBars(
    context,
    theme,
    teamBars ?? computePrepTeamBarsLayout(theme, layout, scene),
  );
}

export type PrepHitTarget =
  | { readonly type: "back" }
  | { readonly type: "tech" }
  | { readonly type: "settings" }
  | { readonly type: "page-prev" }
  | { readonly type: "page-next" }
  | { readonly type: "recruit" }
  | { readonly type: "rules" }
  | { readonly type: "lock" }
  | { readonly type: "team-bar-toggle"; readonly side: PrepTeamSide }
  | { readonly type: "team-bar-zoom"; readonly side: PrepTeamSide }
  | { readonly type: "team-bar-zoom-close" }
  | { readonly type: "team-bar-zoom-backdrop" }
  | { readonly type: "card"; readonly slotIndex: number; readonly indexInPage: number }
  | { readonly type: "farm"; readonly slotIndex: number };

export function hitTestPrepTeamBars(
  bars: PrepTeamBarsLayout,
  x: number,
  y: number,
): PrepHitTarget | null {
  if (bars.zoom) {
    if (pointInRect(bars.zoom.closeHitRect, x, y)) {
      return { type: "team-bar-zoom-close" };
    }
    if (!pointInRect(bars.zoom.panelRect, x, y)) {
      return { type: "team-bar-zoom-backdrop" };
    }
    return null;
  }
  for (const side of [bars.enemy, bars.ally]) {
    if (side.zoomHitRect && pointInRect(side.zoomHitRect, x, y)) {
      return { type: "team-bar-zoom", side: side.side };
    }
    if (pointInRect(side.headerHitRect, x, y)) {
      return { type: "team-bar-toggle", side: side.side };
    }
  }
  return null;
}

function pointInRect(rect: Rect, x: number, y: number): boolean {
  return (
    x >= rect.x &&
    x <= rect.x + rect.width &&
    y >= rect.y &&
    y <= rect.y + rect.height
  );
}

export function hitTestPrep(
  layout: PrepLayout,
  pageIndex: number,
  x: number,
  y: number,
): PrepHitTarget | null {
  if (pointInRect(layout.backRect, x, y)) {
    return { type: "back" };
  }
  if (pointInRect(layout.topBarRect, x, y)) {
    if (pointInRect(layout.techRect, x, y)) {
      return { type: "tech" };
    }
    if (pointInRect(layout.settingsRect, x, y)) {
      return { type: "settings" };
    }
    if (pointInRect(layout.rulesButton, x, y)) {
      return { type: "rules" };
    }
    return null;
  }
  if (pointInRect(layout.pager.prevHitRect, x, y)) {
    return { type: "page-prev" };
  }
  if (pointInRect(layout.pager.nextHitRect, x, y)) {
    return { type: "page-next" };
  }
  if (hitTestButton(
    {
      id: "prep-recruit",
      rect: layout.recruitButton,
      label: PREP_RECRUIT_LABEL,
      variant: "secondary",
    },
    x,
    y,
  )) {
    return { type: "recruit" };
  }
  if (hitTestButton(
    {
      id: "prep-rules",
      rect: layout.rulesButton,
      label: PREP_RULES_LABEL,
      variant: "secondary",
    },
    x,
    y,
  )) {
    return { type: "rules" };
  }
  if (hitTestButton(
    {
      id: "prep-lock",
      rect: layout.lockButton,
      label: PREP_LOCK_LABEL,
      variant: "primary",
    },
    x,
    y,
  )) {
    return { type: "lock" };
  }
  for (let index = 0; index < layout.cardRects.length; index += 1) {
    if (pointInRect(layout.cardRects[index], x, y)) {
      return {
        type: "card",
        slotIndex: pageIndex * PREP_BARRACKS_PAGE_SIZE + index,
        indexInPage: index,
      };
    }
  }
  for (let index = 0; index < layout.farmSlotRects.length; index += 1) {
    if (pointInRect(layout.farmSlotRects[index], x, y)) {
      return { type: "farm", slotIndex: index };
    }
  }
  return null;
}

export interface PrepPageOptions {
  readonly scene?: PrepSceneModel;
  readonly tables?: PrepTables;
  readonly selectedGeneralIds?: readonly string[];
  readonly rulesModel?: PrepRulesModel;
  readonly preferences?: UiPreferences;
  readonly theme?: UiTheme;
  readonly systemInfo?: PlatformSystemInfo;
  readonly mapCamera?: PrepMapCamera | null;
  readonly onAction?: (event: PrepActionEvent) => void;
}

export interface PrepPageState {
  readonly stateId: string;
  readonly screenId: typeof PREP_SCREEN_ID;
  readonly pageId: typeof PREP_PAGE_ID;
  readonly round: number;
  readonly roundsTotal: number;
  readonly phaseLabel: string;
  readonly countdownText: string;
  readonly countdownUrgent: boolean;
  readonly gold: number;
  readonly foodUsed: number;
  readonly foodCap: number;
  readonly pendingEntry: number;
  readonly enemyWall: PrepWallModel;
  readonly allyWall: PrepWallModel;
  readonly pageIndex: number;
  readonly pageCount: number;
  readonly barracksOccupied: number;
  readonly barracksCapacity: number;
  readonly selectedSlot: number | null;
  readonly farmSlotStates: readonly PrepFarmSlotState[];
  readonly farmYieldCount: number;
  readonly locked: PrepLockState;
  readonly rulesOpen: boolean;
  readonly notice: PrepNoticeModel | null;
  readonly lastAction: string | null;
  readonly actionCount: number;
  readonly lastPageSource: string | null;
  readonly lastSwipeAt: number | null;
  readonly safeArea: SafeAreaInsets;
  readonly layout: PrepLayout;
  readonly mapCamera: PrepMapCamera;
  readonly drawerProgress: number;
  readonly teamBarState: PrepTeamResolvedUIState;
  readonly teamBars: PrepTeamBarsLayout;
}

export interface PrepPage extends Page {
  getScene(): PrepSceneModel;
  setScene(scene: PrepSceneModel): void;
  getPageIndex(): number;
  setPageIndex(index: number): void;
  openRules(): void;
  closeRules(): void;
  getState(): PrepPageState;
}

const SWIPE_THRESHOLD = 40;
const SWIPE_TAP_BLOCK_MS = 200;

export function createPrepPage(options: PrepPageOptions = {}): PrepPage {
  const theme = options.theme ?? createTheme(options.preferences);
  let scene = normalizePrepScene(options.scene ?? createDefaultPrepScene());
  let pageIndex = normalizePageIndex(scene.pageIndex);
  let safeArea: SafeAreaInsets = Object.freeze({
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    contentWidth: LOGICAL_WIDTH,
    contentHeight: LOGICAL_HEIGHT,
    logicalHeight: LOGICAL_HEIGHT,
    topStart: 88,
    bottomSafe: 32,
  });
  let rulesOpen = false;
  let rulesModel: PrepRulesModel | null =
    options.rulesModel ??
    (options.tables
      ? buildPrepRulesModel(
          options.tables,
          options.selectedGeneralIds ?? [],
        )
      : null);
  let rulesLayout: PrepRulesLayout | null = null;
  let lastAction: string | null = null;
  let actionCount = 0;
  let lastPageSource: string | null = null;
  let lastSwipeAt: number | null = null;
  let suppressNextTap = false;
  let pressStart: { readonly x: number; readonly y: number } | null = null;
  let drawerStartedAt: number | null = null;
  let lastDrawerProgress = 1;
  let allyTeamCollapsed = false;
  let enemyTeamCollapsed = false;
  let teamZoomSide: PrepTeamSide | null = null;

  const computeLayout = (currentScene: PrepSceneModel = scene): PrepLayout =>
    computePrepLayoutForScene(theme, currentScene, {
      safeTop: safeArea.topStart,
      safeBottom: safeArea.bottomSafe,
      logicalHeight: safeArea.logicalHeight,
      capsule: safeArea.capsule,
    });

  const teamUIState = (): PrepTeamResolvedUIState => ({
    allyCollapsed: allyTeamCollapsed,
    enemyCollapsed: enemyTeamCollapsed,
    zoom: teamZoomSide,
  });

  const computeTeamBars = (
    currentScene: PrepSceneModel = scene,
    currentLayout: PrepLayout = computeLayout(currentScene),
  ): PrepTeamBarsLayout =>
    computePrepTeamBarsLayout(theme, currentLayout, currentScene, teamUIState());

  const emit = (event: PrepActionEvent): void => {
    lastAction = event.type;
    actionCount += 1;
    options.onAction?.(event);
  };

  const ensureRulesModel = (): PrepRulesModel => {
    if (rulesModel === null) {
      rulesModel = buildPrepRulesModel(
        options.tables,
        options.selectedGeneralIds ?? [],
      );
    }
    return rulesModel;
  };

  const ensureRulesLayout = (): PrepRulesLayout => {
    const model = ensureRulesModel();
    rulesLayout = computePrepRulesLayout(theme, model, {
      safeTop: safeArea.topStart,
      safeBottom: safeArea.bottomSafe,
      logicalHeight: safeArea.logicalHeight,
    });
    return rulesLayout;
  };

  const changePage = (
    nextIndex: number,
    source: "pager" | "swipe",
  ): void => {
    const clamped = normalizePageIndex(nextIndex);
    const changed = clamped !== pageIndex;
    pageIndex = clamped;
    lastPageSource = source;
    lastAction = "page";
    actionCount += 1;
    options.onAction?.({
      type: "page",
      source,
      pageIndex,
      stateId: scene.stateId,
    });
    void changed;
  };

  const openRules = (): void => {
    teamZoomSide = null;
    rulesOpen = true;
    ensureRulesLayout();
  };

  const closeRules = (): void => {
    rulesOpen = false;
  };

  const handleTap = (input: TouchInput): boolean => {
    if (rulesOpen) {
      if (!rulesLayout) {
        ensureRulesLayout();
      }
      const layout = rulesLayout!;
      const closeHit = hitTestPrepRules(layout, input.x, input.y);
      if (closeHit === "close" || closeHit === "backdrop") {
        closeRules();
        return true;
      }
      if (
        hitTestPrepRulesCloseButton(layout, input.x, input.y) ||
        hitTestButton(
          {
            id: "prep-rules-close",
            rect: layout.closeButton,
            label: "关闭",
            variant: "primary",
          },
          input.x,
          input.y,
        )
      ) {
        closeRules();
        return true;
      }
      return true;
    }
    const layout = computeLayout();
    const bars = computeTeamBars(scene, layout);
    if (teamZoomSide !== null) {
      const zoomTarget = hitTestPrepTeamBars(bars, input.x, input.y);
      if (zoomTarget?.type === "team-bar-zoom-close" || zoomTarget?.type === "team-bar-zoom-backdrop") {
        teamZoomSide = null;
        lastAction = "team-bar-zoom-close";
      }
      return true;
    }
    const teamTarget = hitTestPrepTeamBars(bars, input.x, input.y);
    if (teamTarget?.type === "team-bar-toggle") {
      if (teamTarget.side === "ally") allyTeamCollapsed = !allyTeamCollapsed;
      else enemyTeamCollapsed = !enemyTeamCollapsed;
      lastAction = "team-bar-toggle";
      return true;
    }
    if (teamTarget?.type === "team-bar-zoom") {
      teamZoomSide = teamTarget.side;
      lastAction = "team-bar-zoom";
      return true;
    }
    if (pointInPrepTeamBarVisual(bars, input.x, input.y)) {
      return true;
    }
    const lockState = scene.lockState ?? "none";
    const target = hitTestPrep(layout, pageIndex, input.x, input.y);
    if (!target) {
      return false;
    }
    if (target.type === "back") {
      emit({ type: "back", source: "tap", stateId: scene.stateId });
      return true;
    }
    if (lockState !== "none") {
      // Locked: only back is allowed; all prep actions are read-only.
      return true;
    }
    switch (target.type) {
      case "tech":
        emit({ type: "tech", source: "tap", stateId: scene.stateId });
        return true;
      case "settings":
        emit({ type: "settings", source: "tap", stateId: scene.stateId });
        return true;
      case "page-prev":
        changePage(pageIndex - 1, "pager");
        return true;
      case "page-next":
        changePage(pageIndex + 1, "pager");
        return true;
      case "recruit":
        emit({
          type: "recruit",
          source: "tap",
          pageIndex,
          stateId: scene.stateId,
        });
        return true;
      case "lock":
        emit({
          type: "lock",
          source: "tap",
          pageIndex,
          stateId: scene.stateId,
        });
        return true;
      case "rules":
        openRules();
        return true;
      case "card": {
        const actualSlot = visiblePrepBarracksSlotMap(scene)[target.slotIndex];
        const card =
          actualSlot === undefined ? null : scene.barracks[actualSlot];
        if (!card || actualSlot === undefined) {
          return true;
        }
        emit({
          type: "card",
          source: "tap",
          slotIndex: actualSlot,
          pageIndex,
          stateId: scene.stateId,
        });
        return true;
      }
      case "farm": {
        const slot = scene.farmSlots[target.slotIndex];
        if (!slot) {
          return true;
        }
        emit({
          type: "farm",
          source: "tap",
          slotIndex: target.slotIndex,
          pageIndex,
          stateId: scene.stateId,
        });
        return true;
      }
      case "team-bar-toggle":
      case "team-bar-zoom":
      case "team-bar-zoom-close":
      case "team-bar-zoom-backdrop":
        return true;
    }
  };

  const handleLongPress = (input: TouchInput): boolean => {
    if (rulesOpen || teamZoomSide !== null) {
      return true;
    }
    const layout = computeLayout();
    const bars = computeTeamBars(scene, layout);
    if (pointInPrepTeamBarVisual(bars, input.x, input.y)) {
      return true;
    }
    if ((scene.lockState ?? "none") !== "none") {
      return true;
    }
    const target = hitTestPrep(layout, pageIndex, input.x, input.y);
    if (!target || target.type !== "card") {
      return false;
    }
    const actualSlot = visiblePrepBarracksSlotMap(scene)[target.slotIndex];
    const card =
      actualSlot === undefined ? null : scene.barracks[actualSlot];
    if (!card || actualSlot === undefined) {
      return true;
    }
    emit({
      type: "card-long-press",
      source: "longPress",
      slotIndex: actualSlot,
      pageIndex,
      stateId: scene.stateId,
    });
    return true;
  };

  const page: PrepPage = {
    id: PREP_PAGE_ID,
    render(frame: RenderContext) {
      safeArea = computeSafeAreaInsets(options.systemInfo, frame.viewport);
      const layout = computeLayout();
      const mapCamera = resolvePrepMapCamera(layout, options.mapCamera ?? null);
      if (drawerStartedAt === null) drawerStartedAt = frame.now;
      lastDrawerProgress = theme.preferences.reducedMotion
        ? 1
        : clamp((frame.now - drawerStartedAt) / PREP_DRAWER_MS, 0, 1);
      drawPrep(
        frame.context,
        theme,
        layout,
        scene,
        pageIndex,
        mapCamera,
        lastDrawerProgress,
        computeTeamBars(scene, layout),
      );
      if (rulesOpen) {
        const model = ensureRulesModel();
        const modalLayout = ensureRulesLayout();
        drawPrepRulesModal(frame.context, theme, model, modalLayout);
      }
    },
    onInput(input: TouchInput) {
      if (input.type === "start") {
        pressStart = { x: input.x, y: input.y };
        suppressNextTap = false;
        return true;
      }
      if (input.type === "move") {
        return true;
      }
      if (input.type === "cancel") {
        pressStart = null;
        return true;
      }
      if (input.type === "end") {
        const start = pressStart;
        pressStart = null;
        if (!start || rulesOpen) {
          return true;
        }
        const dx = input.x - start.x;
        const dy = input.y - start.y;
        const layout = computeLayout();
        const inBarracksBand =
          start.y >= layout.barracksRect.y - 16 &&
          start.y <= layout.barracksRect.y + layout.barracksRect.height + 16 &&
          start.x >= 20 &&
          start.x <= LOGICAL_WIDTH - 20;
        if (
          inBarracksBand &&
          (scene.lockState ?? "none") === "none" &&
          Math.abs(dx) >= SWIPE_THRESHOLD &&
          Math.abs(dx) > Math.abs(dy)
        ) {
          suppressNextTap = true;
          lastSwipeAt = input.timestamp;
          changePage(pageIndex + (dx < 0 ? 1 : -1), "swipe");
        }
        return true;
      }
      if (input.type === "longPress") {
        return handleLongPress(input);
      }
      if (input.type === "tap") {
        if (suppressNextTap) {
          suppressNextTap = false;
          return true;
        }
        if (
          lastSwipeAt !== null &&
          input.timestamp - lastSwipeAt >= 0 &&
          input.timestamp - lastSwipeAt < SWIPE_TAP_BLOCK_MS
        ) {
          return true;
        }
        return handleTap(input);
      }
      return false;
    },
    handleBack() {
      if (rulesOpen) {
        closeRules();
        return true;
      }
      if (teamZoomSide !== null) {
        teamZoomSide = null;
        lastAction = "team-bar-zoom-close";
        return true;
      }
      emit({ type: "back", source: "system", stateId: scene.stateId });
      return options.onAction !== undefined;
    },
    getScene() {
      return Object.freeze({ ...scene, pageIndex });
    },
    setScene(nextScene: PrepSceneModel) {
      const hadPageIndex = nextScene.pageIndex !== undefined;
      scene = normalizePrepScene(nextScene);
      if (hadPageIndex) {
        pageIndex = normalizePageIndex(scene.pageIndex);
      }
    },
    getPageIndex() {
      return pageIndex;
    },
    setPageIndex(index: number) {
      pageIndex = normalizePageIndex(index);
    },
    openRules,
    closeRules,
    getState() {
      const layout = computeLayout();
      const countdown = resolvePrepCountdown(scene);
      const farmYieldCount = computeFarmYieldCount(scene.farmSlots);
      const teamBars = computeTeamBars(scene, layout);
      return Object.freeze({
        stateId: scene.stateId,
        screenId: PREP_SCREEN_ID,
        pageId: PREP_PAGE_ID,
        round: scene.round,
        roundsTotal: scene.roundsTotal,
        phaseLabel: scene.phaseLabel,
        countdownText: countdown.text,
        countdownUrgent: countdown.urgent,
        gold: scene.gold,
        foodUsed: scene.foodUsed,
        foodCap: scene.foodCap,
        pendingEntry: scene.pendingEntry,
        enemyWall: scene.enemyWall,
        allyWall: scene.allyWall,
        pageIndex,
        pageCount: PREP_BARRACKS_PAGE_COUNT,
        barracksOccupied: layout.barracksOccupied,
        barracksCapacity: PREP_BARRACKS_CAPACITY,
        selectedSlot: scene.selectedSlot ?? null,
        farmSlotStates: Object.freeze(
          scene.farmSlots.map((slot) => slot.state),
        ),
        farmYieldCount,
        locked: scene.lockState ?? "none",
        rulesOpen,
        notice: scene.notice ?? null,
        lastAction,
        actionCount,
        lastPageSource,
        lastSwipeAt,
        safeArea,
        layout,
        mapCamera: resolvePrepMapCamera(layout, options.mapCamera ?? null),
        drawerProgress: lastDrawerProgress,
        teamBarState: Object.freeze(teamUIState()),
        teamBars,
      });
    },
  };
  return page;
}

export function openPrepPage(
  app: AppShell,
  options: PrepPageOptions = {},
): PrepPage {
  const page = createPrepPage(options);
  app.pushPage(page);
  return page;
}

export { PREP_RULES_TITLE };
export type {
  PrepRuleGroup,
  PrepRuleGroupKey,
  PrepRuleProbRowLayout,
  PrepRulesLayout,
  PrepRulesLayoutOptions,
  PrepRuleTextLine,
  PrepRulesModel,
  PrepTables,
} from "./prep-rules.ts";
export {
  buildPrepRulesModel,
  computePrepRulesLayout,
  drawPrepRulesModal,
  hitTestPrepRules,
  hitTestPrepRulesCloseButton,
};
