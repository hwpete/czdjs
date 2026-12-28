import type { AppShell } from "../../app/index.ts";
import type { Page, RenderContext, TouchInput } from "../../app/types.ts";
import {
  type BarracksConfig,
  type DeployedEntity,
  type OperationFailure,
  type ResourceFailureCode,
  type SideResourceState,
  type SynthesisInfo,
  advanceRound as advanceBarracksRound,
  createSideResourceState,
  deployGeneralFromSlot,
  deployUnitFromSlot,
  foodRemaining,
  foodUsed as computeFoodUsed,
  performSlotAction,
  recruitDraw,
  recruitFarmer,
  refreshSlot,
  setPhase,
} from "../../core/barracks/index.ts";
import { MatchRandomStreams } from "../../core/rng/index.ts";
import type { Xorshift32Stream } from "../../core/rng/index.ts";
import type { MatchController, MatchSide } from "../../core/match/index.ts";
import type {
  FormationRecipe,
  LoadoutCatalog,
} from "../../core/loadout/index.ts";
import type { PlatformSystemInfo } from "../../platform/types.ts";
import { easeOutCubic } from "../../app/motion.ts";
import { LOGICAL_WIDTH } from "../canvas/viewport.ts";
import { computeSafeAreaInsets } from "../ui/safe-area.ts";
import type { SafeAreaInsets } from "../ui/safe-area.ts";
import { createTheme } from "../ui/tokens.ts";
import type { UiPreferences, UiTheme } from "../ui/tokens.ts";
import {
  PREP_BARRACKS_PAGE_COUNT,
  PREP_BARRACKS_PAGE_SIZE,
  PREP_DRAWER_MS,
  PREP_HANDOFF_FADE_MS,
  PREP_HANDOFF_FADE_REDUCED_MS,
  PREP_FARM_FULL_NOTICE,
  PREP_FARM_ROW_HEIGHT,
  PREP_FORMATION_RECIPE_EMPTY_NO_CONFIG,
  PREP_MAP_ZOOM_MAX,
  PREP_MAP_ZOOM_MIN,
  PREP_RULES_TITLE,
  PREP_SCREEN_ID,
  PREP_PAGE_ID,
  buildPrepRulesModel,
  canPreviewPrepFormationRecipe,
  clampPrepMapPan,
  computePrepDefaultMapCamera,
  computePrepEntryFocusCamera,
  computePrepLayoutForScene,
  computePrepRulesLayout,
  computePrepTeamBarsLayout,
  drawPrep,
  drawPrepRulesModal,
  hitTestPrep,
  hitTestPrepRules,
  hitTestPrepRulesCloseButton,
  hitTestPrepTeamBars,
  isPrepTeamBarPoint,
  normalizePrepScene,
  resolvePrepFormationRecipes,
  resolvePrepFormationRecipeEmptyText,
  resolvePrepMapCamera,
  visiblePrepBarracksSlotMap,
} from "./prep.ts";
import type {
  PrepActionEvent,
  PrepCardKind,
  PrepCardModel,
  PrepFarmSlotModel,
  PrepHitTarget,
  PrepLayout,
  PrepLockState,
  PrepMapCamera,
  PrepNoticeModel,
  PrepRenderOptions,
  PrepRulesLayout,
  PrepRulesModel,
  PrepSceneModel,
  PrepTables,
  PrepTeamBarsLayout,
  PrepTeamMember,
  PrepTeamRoster,
  PrepTeamSide,
  PrepTeamResolvedUIState,
  PrepTokenModel,
} from "./prep.ts";

export const PREP_LONG_PRESS_MS = 400;
export const PREP_POINTER_MOVE_TOLERANCE = 12;
export const PREP_SWIPE_THRESHOLD = 40;
export const PREP_SWIPE_TAP_BLOCK_MS = 200;
export const PREP_RECIPE_PREVIEW_MS = 2500;
export const PREP_SWAP_REVEAL_MS = 240;
export const PREP_BADGE_MS = 1200;
export const PREP_NOTICE_MS = 1500;

export const PREP_NOTICE_BARRACKS_FULL = "兵营已满：无空槽，不扣金";
export const PREP_NOTICE_EMPTY_POOL = "字库异常：有效池为空";
export const PREP_NOTICE_LOCKED = "已锁定，不可再操作";
export const PREP_NOTICE_SWAP_HOLD = "长按 400ms · 松手扣 4 金重掷该格";
export const PREP_NOTICE_SWAP_CANCELLED = "已取消换字，不扣金";
export const PREP_NOTICE_NO_FARM_CHAR = "兵营中没有「农」字，无法招农";

export type PrepActionKind =
  | "recruit"
  | "card"
  | "swap-begin"
  | "swap-commit"
  | "swap-cancel"
  | "lock"
  | "advance"
  | "farm";

export interface PrepActionResult {
  readonly ok: boolean;
  readonly action: PrepActionKind | "noop";
  readonly code: ResourceFailureCode | "LOCKED" | "EMPTY_SLOT" | null;
  readonly notice: PrepNoticeModel | null;
  readonly goldBefore: number;
  readonly goldAfter: number;
  readonly slotIndex: number | null;
  readonly synthesis: SynthesisInfo | null;
}

export interface PrepActionRecord {
  readonly sequence: number;
  readonly action: PrepActionKind | "noop";
  readonly ok: boolean;
  readonly code: string | null;
  readonly slotIndex: number | null;
  readonly goldBefore: number;
  readonly goldAfter: number;
  readonly at: number;
  readonly notice: PrepNoticeModel | null;
}

export interface PrepSessionOptions {
  readonly config: BarracksConfig;
  readonly state?: SideResourceState;
  readonly selectedGenerals?: readonly string[];
  readonly stream?: Xorshift32Stream;
  readonly seed?: number;
  readonly round?: number;
  readonly gold?: number;
  readonly roundsTotal?: number;
  readonly countdownSeconds?: number;
  readonly now?: () => number;
  readonly enemyWall?: PrepSceneModel["enemyWall"];
  readonly allyWall?: PrepSceneModel["allyWall"];
  readonly enemyTokens?: readonly PrepTokenModel[];
  readonly initialPageIndex?: number;
  readonly match?: MatchController;
  readonly matchSide?: MatchSide;
}

export interface PrepSession {
  readonly config: BarracksConfig;
  readonly selectedGenerals: readonly string[];
  getResourceState(): SideResourceState;
  getLockState(): PrepLockState;
  getSelectedSlot(): number | null;
  getPageIndex(): number;
  setPageIndex(index: number): void;
  getSwapState(): PrepSwapView | null;
  getHistory(): readonly PrepActionRecord[];
  getLastResult(): PrepActionResult | null;
  getScene(now?: number): PrepSceneModel;
  recruit(now?: number): PrepActionResult;
  clickCard(slotIndex: number, now?: number): PrepActionResult;
  clickFarmSlot(slotIndex: number, now?: number): PrepActionResult;
  beginSwap(slotIndex: number, now?: number): PrepActionResult;
  commitSwap(now?: number): PrepActionResult;
  cancelSwap(now?: number): PrepActionResult;
  lock(now?: number): PrepActionResult;
  setLockState(lockState: PrepLockState, now?: number): void;
  advanceRound(now?: number): PrepActionResult;
}

export interface PrepSwapView {
  readonly slotIndex: number;
  readonly phase: "holding" | "revealing";
  readonly startedAt: number;
}

interface NoticeEntry {
  readonly notice: PrepNoticeModel;
  readonly until: number;
}

interface SlotEffect {
  readonly slotIndex: number;
  readonly until: number;
}

interface SwapEntry {
  slotIndex: number;
  phase: "holding" | "revealing";
  startedAt: number;
  revealAt: number;
  oldGlyph: string;
  oldKind: PrepCardKind;
  entry: { readonly glyph: string; readonly slotIndex: number } | null;
  synthesis: SynthesisInfo | null;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function normalizePageIndex(_value: number): number {
  return 0;
}

export function createPrepSession(options: PrepSessionOptions): PrepSession {
  const config = options.config;
  const selectedGenerals = Object.freeze(
    options.selectedGenerals
      ? [...options.selectedGenerals]
      : [...(config.generals.filter((general) => general.enabled).slice(0, 1).map((general) => general.id))],
  );
  const match = options.match ?? null;
  const matchSide: MatchSide = options.matchSide ?? "player";
  let resourceState: SideResourceState =
    options.state ??
    match?.getSideResourceState(matchSide) ??
    createSideResourceState(config, {
      selectedGenerals,
      round: options.round ?? 1,
      phase: "prep",
      gold: options.gold,
    });
  const stream: Xorshift32Stream =
    options.stream ??
    new MatchRandomStreams(options.seed ?? 20261219).draw("player");
  const nowFn = options.now ?? Date.now;
  let lockState: PrepLockState = "none";
  let selectedSlot: number | null = null;
  let pageIndex = normalizePageIndex(options.initialPageIndex ?? 0);
  let noticeEntry: NoticeEntry | null = null;
  let newEffect: SlotEffect | null = null;
  let fusedEffect: SlotEffect | null = null;
  let swapEntry: SwapEntry | null = null;
  let stateId = "SCR05-P01";
  let lastResult: PrepActionResult | null = null;
  const history: PrepActionRecord[] = [];

  const syncMatch = (now?: number): void => {
    if (!match) return;
    if (now !== undefined) {
      match.update(now);
    }
    resourceState = match.getSideResourceState(matchSide);
    const sideState = match.getSideState(matchSide);
    if (!sideState.locked) {
      lockState = "none";
    } else {
      lockState = sideState.lockedByTimeout ? "timeout" : "locked";
    }
  };

  const matchFailure = (failure: {
    readonly code: string;
    readonly message: string;
    readonly details?: Readonly<Record<string, unknown>>;
  }): OperationFailure =>
    Object.freeze({
      ok: false as const,
      code: failure.code as ResourceFailureCode,
      message: failure.message,
      ...(failure.details !== undefined ? { details: failure.details } : {}),
    });

  const expireEffects = (now: number): void => {
    if (noticeEntry && now >= noticeEntry.until) {
      noticeEntry = null;
    }
    if (newEffect && now >= newEffect.until) {
      newEffect = null;
    }
    if (fusedEffect && now >= fusedEffect.until) {
      fusedEffect = null;
    }
    if (
      swapEntry &&
      swapEntry.phase === "revealing" &&
      now >= swapEntry.revealAt
    ) {
      const finished = swapEntry;
      swapEntry = null;
      if (finished.synthesis) {
        fusedEffect = {
          slotIndex: finished.synthesis.integratedSlotIndex,
          until: now + PREP_BADGE_MS,
        };
      } else if (finished.entry) {
        newEffect = {
          slotIndex: finished.entry.slotIndex,
          until: now + PREP_BADGE_MS,
        };
      }
    }
  };

  const setNotice = (
    tone: PrepNoticeModel["tone"],
    text: string,
    now: number,
  ): PrepNoticeModel => {
    const notice: PrepNoticeModel = Object.freeze({ tone, text });
    noticeEntry = { notice, until: now + PREP_NOTICE_MS };
    return notice;
  };

  const clearNotice = (): void => {
    noticeEntry = null;
  };

  const record = (
    result: PrepActionResult,
    at: number,
  ): PrepActionResult => {
    lastResult = result;
    history.push(
      Object.freeze({
        sequence: history.length + 1,
        action: result.action,
        ok: result.ok,
        code: result.code,
        slotIndex: result.slotIndex,
        goldBefore: result.goldBefore,
        goldAfter: result.goldAfter,
        at,
        notice: result.notice,
      }),
    );
    return result;
  };

  const failureResult = (
    action: PrepActionKind,
    code: ResourceFailureCode | "LOCKED" | "EMPTY_SLOT",
    notice: PrepNoticeModel | null,
    slotIndex: number | null,
    at: number,
    goldBefore = resourceState.gold,
  ): PrepActionResult =>
    record(
      {
        ok: false,
        action,
        code,
        notice,
        goldBefore,
        goldAfter: resourceState.gold,
        slotIndex,
        synthesis: null,
      },
      at,
    );

  const describeFailure = (failure: OperationFailure): string => {
    switch (failure.code) {
      case "NOT_ENOUGH_GOLD":
        return "金币不足";
      case "BARRACKS_FULL":
        return PREP_NOTICE_BARRACKS_FULL;
      case "FOOD_INSUFFICIENT": {
        const required = Number(failure.details?.required ?? 0);
        const remaining = Number(
          failure.details?.remaining ?? foodRemaining(resourceState),
        );
        const used = Number(
          failure.details?.foodUsed ?? computeFoodUsed(resourceState),
        );
        const cap = Number(
          failure.details?.foodCapacityCurrent ??
            resourceState.foodCapacityCurrent,
        );
        const short = Math.max(0, required - remaining);
        return `粮不足：出战需 ${required} · 余 ${remaining} · 缺 ${short}（占 ${used}/${cap}）`;
      }
      case "FARM_SLOTS_FULL":
      case "INVALID_FARM_SLOT":
        return PREP_FARM_FULL_NOTICE;
      case "EMPTY_POOL":
        return PREP_NOTICE_EMPTY_POOL;
      case "NAME_INCOMPLETE": {
        const generalId =
          typeof failure.details?.generalId === "string"
            ? failure.details.generalId
            : null;
        const missingRaw = failure.details?.missingCharIds;
        const missingIds = Array.isArray(missingRaw)
          ? missingRaw.filter((value): value is string => typeof value === "string")
          : [];
        const missingGlyphs = missingIds
          .map((charId) => config.character(charId)?.glyph ?? "")
          .join("");
        const recipe = generalId ? config.recipeFor(generalId).filter((entry) => entry.required) : [];
        const total = recipe.length;
        const heldCount = Math.max(0, total - missingIds.length);
        if (missingGlyphs.length > 0 || total > 0) {
          return `缺${missingGlyphs} ${heldCount}/${total}，集齐自动合成`;
        }
        return "缺姓名字，集齐自动合成";
      }
      case "DUPLICATE_GENERAL":
        return "该武将已出战或待入场";
      case "GENERAL_CAPACITY_FULL":
        return "武将容量已满，无法出战";
      case "INVALID_PHASE":
        return PREP_NOTICE_LOCKED;
      case "EMPTY_SLOT":
        return "该格为空，无法操作";
      case "INVALID_SLOT":
      case "NOT_UNIT_CHAR":
      case "NOT_FARM_CHAR":
      case "NOT_GENERAL_CARD":
      case "INVALID_SLOT_CONTENT":
      default:
        return "该牌当前不可操作";
    }
  };

  const lockedNotice = (): PrepNoticeModel =>
    Object.freeze({ tone: "failure", text: PREP_NOTICE_LOCKED });

  const syncStateId = (): void => {
    const occupied = resourceState.barracksSlots.filter((slot) => slot !== null).length;
    if (lockState !== "none") {
      stateId = lockState === "timeout" ? "SCR05-P12" : "SCR05-P11";
      return;
    }
    if (swapEntry?.phase === "holding") {
      stateId = "SCR05-P19";
      return;
    }
    if (noticeEntry?.notice.tone === "failure") {
      const text = noticeEntry.notice.text;
      if (text.startsWith("兵营已满")) stateId = "SCR05-P05";
      else if (text.startsWith("金币不足")) stateId = "SCR05-P02";
      else if (text.startsWith("粮不足")) stateId = "SCR05-P04";
      else if (text.startsWith("屯田位已满")) stateId = "SCR05-P06";
      else if (text.startsWith("字库异常")) stateId = "SCR05-P08";
      else if (text.startsWith("换字失败")) stateId = "SCR05-P22";
    } else if (occupied === 0) {
      stateId = "SCR05-P23";
    } else if (fusedEffect) {
      stateId = "SCR05-P17";
    } else if (selectedSlot !== null) {
      const selectedCard = resourceState.barracksSlots[selectedSlot];
      if (selectedCard !== null && config.character(selectedCard)?.charType === "name") {
        stateId = "SCR05-P03";
      }
    }
  };

  const applyFailure = (
    action: PrepActionKind,
    failure: OperationFailure,
    slotIndex: number | null,
    at: number,
    prefix = "",
  ): PrepActionResult => {
    const text = `${prefix}${describeFailure(failure)}`;
    const tone: PrepNoticeModel["tone"] =
      failure.code === "NAME_INCOMPLETE" ? "info" : "failure";
    const notice = setNotice(tone, text, at);
    syncStateId();
    return failureResult(action, failure.code, notice, slotIndex, at);
  };

  const recruit = (now = nowFn()): PrepActionResult => {
    expireEffects(now);
    syncMatch(now);
    if (lockState !== "none") {
      const notice = setNotice("failure", PREP_NOTICE_LOCKED, now);
      syncStateId();
      return failureResult("recruit", "LOCKED", notice, null, now);
    }
    const goldBefore = resourceState.gold;
    if (match) {
      const outcome = match.recruit(matchSide, now);
      if (!outcome.ok) {
        return applyFailure("recruit", matchFailure(outcome), null, now);
      }
      resourceState = match.getSideResourceState(matchSide);
      const result = outcome.result;
      if (!result.ok) {
        return applyFailure("recruit", result, null, now);
      }
      const synthesis = result.synthesis;
      if (synthesis) {
        newEffect = null;
        fusedEffect = {
          slotIndex: synthesis.integratedSlotIndex,
          until: now + PREP_BADGE_MS,
        };
        const generalName =
          config.general(synthesis.generalId)?.name ?? synthesis.generalId;
        setNotice(
          "success",
          `已合成${generalName}，不扣金 · 可直接单击出战`,
          now,
        );
      } else {
        newEffect = {
          slotIndex: result.entry.slotIndex,
          until: now + PREP_BADGE_MS,
        };
        setNotice(
          "success",
          `征兵成功：扣 ${config.recruitDrawCostGold} 金，抽到「${result.entry.glyph}」入空槽`,
          now,
        );
      }
      syncStateId();
      const notice = noticeEntry?.notice ?? null;
      return record(
        {
          ok: true,
          action: "recruit",
          code: null,
          notice,
          goldBefore,
          goldAfter: resourceState.gold,
          slotIndex: synthesis?.integratedSlotIndex ?? result.entry.slotIndex,
          synthesis,
        },
        now,
      );
    }
    const result = recruitDraw(resourceState, config, stream);
    if (!result.ok) {
      return applyFailure("recruit", result, null, now);
    }
    resourceState = result.state;
    const synthesis = result.synthesis;
    if (synthesis) {
      newEffect = null;
      fusedEffect = {
        slotIndex: synthesis.integratedSlotIndex,
        until: now + PREP_BADGE_MS,
      };
      const generalName = config.general(synthesis.generalId)?.name ?? synthesis.generalId;
      setNotice("success", `已合成${generalName}，不扣金 · 可直接单击出战`, now);
    } else {
      newEffect = { slotIndex: result.entry.slotIndex, until: now + PREP_BADGE_MS };
      setNotice(
        "success",
        `征兵成功：扣 ${config.recruitDrawCostGold} 金，抽到「${result.entry.glyph}」入空槽`,
        now,
      );
    }
    syncStateId();
    const notice = noticeEntry?.notice ?? null;
    return record(
      {
        ok: true,
        action: "recruit",
        code: null,
        notice,
        goldBefore,
        goldAfter: resourceState.gold,
        slotIndex: synthesis?.integratedSlotIndex ?? result.entry.slotIndex,
        synthesis,
      },
      now,
    );
  };

  const clickCard = (slotIndex: number, now = nowFn()): PrepActionResult => {
    expireEffects(now);
    syncMatch(now);
    const goldBefore = resourceState.gold;
    if (lockState !== "none") {
      const notice = setNotice("failure", PREP_NOTICE_LOCKED, now);
      syncStateId();
      return failureResult("card", "LOCKED", notice, slotIndex, now);
    }
    if (
      !Number.isSafeInteger(slotIndex) ||
      slotIndex < 0 ||
      slotIndex >= resourceState.barracksSlots.length
    ) {
      return failureResult("card", "EMPTY_SLOT", null, slotIndex, now);
    }
    const cardId = resourceState.barracksSlots[slotIndex];
    if (cardId === null) {
      selectedSlot = null;
      syncStateId();
      return failureResult("card", "EMPTY_SLOT", null, slotIndex, now);
    }
    selectedSlot = slotIndex;
    const character = config.character(cardId);
    const general = config.general(cardId);
    if (match) {
      const outcome = match.deploySlot(matchSide, slotIndex, now);
      if (!outcome.ok) {
        return applyFailure("card", matchFailure(outcome), slotIndex, now);
      }
      resourceState = match.getSideResourceState(matchSide);
      const deployed = outcome.result;
      if (!deployed.ok) {
        return applyFailure("card", deployed, slotIndex, now);
      }
      if (newEffect?.slotIndex === slotIndex) newEffect = null;
      if (fusedEffect?.slotIndex === slotIndex) fusedEffect = null;
      selectedSlot = null;
      if (deployed.action === "deploy_unit") {
        const glyph = character?.glyph ?? "";
        setNotice(
          "success",
          `「${glyph}」出战 · 占粮 ${deployed.foodSlot} · 0 金`,
          now,
        );
      } else if (deployed.action === "deploy_general") {
        const name = general?.name ?? general?.id ?? "";
        setNotice(
          "success",
          `「${name}」出战 · 占粮 ${deployed.foodSlot} · 待入场`,
          now,
        );
      } else {
        setNotice(
          "success",
          `招农成功 · 占田位 ${deployed.farmSlotIndex + 1} · 0 金`,
          now,
        );
      }
      syncStateId();
      const notice = noticeEntry?.notice ?? null;
      return record(
        {
          ok: true,
          action: "card",
          code: null,
          notice,
          goldBefore,
          goldAfter: resourceState.gold,
          slotIndex,
          synthesis: null,
        },
        now,
      );
    }
    let result: ReturnType<typeof performSlotAction>;
    if (general) {
      result = deployGeneralFromSlot(resourceState, config, slotIndex, "ally");
    } else if (character?.charType === "unit") {
      result = deployUnitFromSlot(resourceState, config, slotIndex, "ally");
    } else if (character?.charType === "farm") {
      result = recruitFarmer(resourceState, config, slotIndex, "ally");
    } else {
      result = performSlotAction(resourceState, config, slotIndex, "ally");
    }
    if (!result.ok) {
      return applyFailure("card", result, slotIndex, now);
    }
    resourceState = result.state;
    if (newEffect?.slotIndex === slotIndex) newEffect = null;
    if (fusedEffect?.slotIndex === slotIndex) fusedEffect = null;
    selectedSlot = null;
    if (result.action === "deploy_unit") {
      const glyph = character?.glyph ?? "";
      setNotice(
        "success",
        `「${glyph}」出战 · 占粮 ${result.foodSlot} · 0 金`,
        now,
      );
    } else if (result.action === "deploy_general") {
      const name = general?.name ?? general?.id ?? "";
      setNotice(
        "success",
        `「${name}」出战 · 占粮 ${result.foodSlot} · 待入场`,
        now,
      );
    } else if (result.action === "recruit_farmer") {
      setNotice(
        "success",
        `招农成功 · 占田位 ${result.farmSlotIndex + 1} · 0 金`,
        now,
      );
    }
    syncStateId();
    const notice = noticeEntry?.notice ?? null;
    return record(
      {
        ok: true,
        action: "card",
        code: null,
        notice,
        goldBefore,
        goldAfter: resourceState.gold,
        slotIndex,
        synthesis: null,
      },
      now,
    );
  };

  const clickFarmSlot = (slotIndex: number, now = nowFn()): PrepActionResult => {
    expireEffects(now);
    syncMatch(now);
    const goldBefore = resourceState.gold;
    if (lockState !== "none") {
      const notice = setNotice("failure", PREP_NOTICE_LOCKED, now);
      syncStateId();
      return failureResult("farm", "LOCKED", notice, slotIndex, now);
    }
    if (slotIndex < 0 || slotIndex >= resourceState.farmSlots.length) {
      return failureResult("farm", "INVALID_FARM_SLOT", null, slotIndex, now);
    }
    if (resourceState.farmSlots[slotIndex].farmerId !== null) {
      const notice = setNotice("info", "该田位已有农夫", now);
      syncStateId();
      return failureResult("farm", "FARM_SLOTS_FULL", notice, slotIndex, now);
    }
    let farmerSlot = -1;
    for (let index = 0; index < resourceState.barracksSlots.length; index += 1) {
      const cardId = resourceState.barracksSlots[index];
      if (cardId === null) continue;
      if (config.character(cardId)?.charType === "farm") {
        farmerSlot = index;
        break;
      }
    }
    if (farmerSlot < 0) {
      const notice = setNotice("info", PREP_NOTICE_NO_FARM_CHAR, now);
      syncStateId();
      return failureResult("farm", "NOT_FARM_CHAR", notice, slotIndex, now);
    }
    if (match) {
      const outcome = match.recruitFarmer(matchSide, farmerSlot, slotIndex, now);
      if (!outcome.ok) {
        return applyFailure("farm", matchFailure(outcome), farmerSlot, now);
      }
      resourceState = match.getSideResourceState(matchSide);
      const farmed = outcome.result;
      if (!farmed.ok) {
        return applyFailure("farm", farmed, farmerSlot, now);
      }
      if (newEffect?.slotIndex === farmerSlot) newEffect = null;
      if (selectedSlot === farmerSlot) selectedSlot = null;
      setNotice(
        "success",
        `招农成功 · 占田位 ${farmed.farmSlotIndex + 1} · 0 金`,
        now,
      );
      syncStateId();
      const notice = noticeEntry?.notice ?? null;
      return record(
        {
          ok: true,
          action: "farm",
          code: null,
          notice,
          goldBefore,
          goldAfter: resourceState.gold,
          slotIndex: farmerSlot,
          synthesis: null,
        },
        now,
      );
    }
    const result = recruitFarmer(
      resourceState,
      config,
      farmerSlot,
      "ally",
      slotIndex,
    );
    if (!result.ok) {
      return applyFailure("farm", result, farmerSlot, now);
    }
    resourceState = result.state;
    if (newEffect?.slotIndex === farmerSlot) newEffect = null;
    if (selectedSlot === farmerSlot) selectedSlot = null;
    setNotice(
      "success",
      `招农成功 · 占田位 ${result.farmSlotIndex + 1} · 0 金`,
      now,
    );
    syncStateId();
    const notice = noticeEntry?.notice ?? null;
    return record(
      {
        ok: true,
        action: "farm",
        code: null,
        notice,
        goldBefore,
        goldAfter: resourceState.gold,
        slotIndex: farmerSlot,
        synthesis: null,
      },
      now,
    );
  };

  const beginSwap = (slotIndex: number, now = nowFn()): PrepActionResult => {
    expireEffects(now);
    syncMatch(now);
    const goldBefore = resourceState.gold;
    if (lockState !== "none") {
      const notice = setNotice("failure", PREP_NOTICE_LOCKED, now);
      syncStateId();
      return failureResult("swap-begin", "LOCKED", notice, slotIndex, now);
    }
    if (
      !Number.isSafeInteger(slotIndex) ||
      slotIndex < 0 ||
      slotIndex >= resourceState.barracksSlots.length
    ) {
      return failureResult("swap-begin", "EMPTY_SLOT", null, slotIndex, now);
    }
    const cardId = resourceState.barracksSlots[slotIndex];
    if (cardId === null) {
      const notice = setNotice("failure", "空位不可换字", now);
      syncStateId();
      return failureResult("swap-begin", "EMPTY_SLOT", notice, slotIndex, now);
    }
    if (resourceState.gold < config.refreshCostGold) {
      const notice = setNotice("failure", "金币不足 · 无法换字", now);
      syncStateId();
      return failureResult("swap-begin", "NOT_ENOUGH_GOLD", notice, slotIndex, now, goldBefore);
    }
    const oldGlyph = currentCardGlyph(cardId);
    const oldKind = buildCard(slotIndex)?.kind ?? "troop";
    selectedSlot = slotIndex;
    swapEntry = {
      slotIndex,
      phase: "holding",
      startedAt: now,
      revealAt: 0,
      oldGlyph,
      oldKind,
      entry: null,
      synthesis: null,
    };
    setNotice("info", PREP_NOTICE_SWAP_HOLD, now);
    syncStateId();
    const notice = noticeEntry?.notice ?? null;
    return record(
      {
        ok: true,
        action: "swap-begin",
        code: null,
        notice,
        goldBefore,
        goldAfter: resourceState.gold,
        slotIndex,
        synthesis: null,
      },
      now,
    );
  };

  const cancelSwap = (now = nowFn()): PrepActionResult => {
    expireEffects(now);
    const goldBefore = resourceState.gold;
    if (!swapEntry || swapEntry.phase !== "holding") {
      return record(
        {
          ok: false,
          action: "swap-cancel",
          code: "INVALID_PHASE",
          notice: null,
          goldBefore,
          goldAfter: resourceState.gold,
          slotIndex: swapEntry?.slotIndex ?? null,
          synthesis: null,
        },
        now,
      );
    }
    const slotIndex = swapEntry.slotIndex;
    swapEntry = null;
    const notice = setNotice("info", PREP_NOTICE_SWAP_CANCELLED, now);
    syncStateId();
    return record(
      {
        ok: true,
        action: "swap-cancel",
        code: null,
        notice,
        goldBefore,
        goldAfter: resourceState.gold,
        slotIndex,
        synthesis: null,
      },
      now,
    );
  };

  const commitSwap = (now = nowFn()): PrepActionResult => {
    expireEffects(now);
    syncMatch(now);
    const goldBefore = resourceState.gold;
    if (!swapEntry || swapEntry.phase !== "holding") {
      return record(
        {
          ok: false,
          action: "swap-commit",
          code: "INVALID_PHASE",
          notice: null,
          goldBefore,
          goldAfter: resourceState.gold,
          slotIndex: swapEntry?.slotIndex ?? null,
          synthesis: null,
        },
        now,
      );
    }
    const slotIndex = swapEntry.slotIndex;
    let refreshed: {
      readonly previousCardId: string;
      readonly entry: { readonly glyph: string; readonly slotIndex: number };
      readonly synthesis: SynthesisInfo | null;
    };
    if (match) {
      const outcome = match.refreshSlot(matchSide, slotIndex, now);
      if (!outcome.ok) {
        swapEntry = null;
        return applyFailure("swap-commit", matchFailure(outcome), slotIndex, now, "换字失败：");
      }
      resourceState = match.getSideResourceState(matchSide);
      if (!outcome.result.ok) {
        swapEntry = null;
        return applyFailure("swap-commit", matchFailure(outcome.result), slotIndex, now, "换字失败：");
      }
      refreshed = outcome.result;
    } else {
      const local = refreshSlot(resourceState, config, stream, slotIndex);
      if (!local.ok) {
        swapEntry = null;
        return applyFailure("swap-commit", local, slotIndex, now, "换字失败：");
      }
      resourceState = local.state;
      refreshed = local;
    }
    const result = refreshed;
    const synthesis = result.synthesis;
    if (newEffect?.slotIndex === slotIndex) newEffect = null;
    if (fusedEffect?.slotIndex === slotIndex) fusedEffect = null;
    swapEntry = {
      slotIndex,
      phase: "revealing",
      startedAt: now - PREP_SWAP_REVEAL_MS,
      revealAt: now + PREP_SWAP_REVEAL_MS,
      oldGlyph: currentCardGlyph(result.previousCardId),
      oldKind: swapEntry.oldKind,
      entry: { glyph: result.entry.glyph, slotIndex: result.entry.slotIndex },
      synthesis,
    };
    if (synthesis) {
      const generalName = config.general(synthesis.generalId)?.name ?? synthesis.generalId;
      setNotice("success", `已合成${generalName}，不扣金 · 可直接单击出战`, now);
    } else {
      setNotice(
        "success",
        `换字成功：扣 ${config.refreshCostGold} 金，抽到「${result.entry.glyph}」`,
        now,
      );
    }
    syncStateId();
    const notice = noticeEntry?.notice ?? null;
    return record(
      {
        ok: true,
        action: "swap-commit",
        code: null,
        notice,
        goldBefore,
        goldAfter: resourceState.gold,
        slotIndex,
        synthesis,
      },
      now,
    );
  };

  const lock = (now = nowFn()): PrepActionResult => {
    expireEffects(now);
    syncMatch(now);
    const goldBefore = resourceState.gold;
    if (lockState !== "none") {
      return record(
        {
          ok: false,
          action: "lock",
          code: "LOCKED",
          notice: null,
          goldBefore,
          goldAfter: resourceState.gold,
          slotIndex: null,
          synthesis: null,
        },
        now,
      );
    }
    if (swapEntry?.phase === "holding") {
      swapEntry = null;
    }
    if (match) {
      const outcome = match.lock(matchSide, now);
      if (!outcome.ok) {
        return failureResult("lock", "LOCKED", null, null, now);
      }
      lockState = match.getSideState(matchSide).lockedByTimeout
        ? "timeout"
        : "locked";
      resourceState = match.getSideResourceState(matchSide);
      clearNotice();
      syncStateId();
      return record(
        {
          ok: true,
          action: "lock",
          code: null,
          notice: null,
          goldBefore,
          goldAfter: resourceState.gold,
          slotIndex: null,
          synthesis: null,
        },
        now,
      );
    }
    lockState = "locked";
    resourceState = setPhase(resourceState, "lock_wait");
    clearNotice();
    syncStateId();
    return record(
      {
        ok: true,
        action: "lock",
        code: null,
        notice: null,
        goldBefore,
        goldAfter: resourceState.gold,
        slotIndex: null,
        synthesis: null,
      },
      now,
    );
  };

  const setLockState = (next: PrepLockState, now = nowFn()): void => {
    expireEffects(now);
    if (swapEntry?.phase === "holding") {
      swapEntry = null;
    }
    lockState = next;
    if (next !== "none") {
      resourceState = setPhase(resourceState, "lock_wait");
      clearNotice();
    }
    syncStateId();
  };

  const advanceRound = (now = nowFn()): PrepActionResult => {
    expireEffects(now);
    const goldBefore = resourceState.gold;
    if (lockState !== "none" || resourceState.phase !== "prep") {
      return failureResult("advance", "LOCKED", null, null, now);
    }
    const result = advanceBarracksRound(resourceState, config);
    resourceState = result.state;
    newEffect = null;
    fusedEffect = null;
    selectedSlot = null;
    syncStateId();
    return record(
      {
        ok: true,
        action: "advance",
        code: null,
        notice: null,
        goldBefore,
        goldAfter: resourceState.gold,
        slotIndex: null,
        synthesis: null,
      },
      now,
    );
  };

  function currentCardGlyph(cardId: string | null): string {
    if (cardId === null) return "";
    const character = config.character(cardId);
    if (character) return character.glyph;
    const general = config.general(cardId);
    if (general) return general.name;
    return "";
  }

  const buildCard = (slotIndex: number): PrepCardModel | null => {
    const cardId = resourceState.barracksSlots[slotIndex];
    if (cardId === null) return null;
    const remainingFood = foodRemaining(resourceState);
    const character = config.character(cardId);
    if (character) {
      if (character.charType === "unit") {
        const unit = character.unitId ? config.unit(character.unitId) : null;
        if (unit && remainingFood < unit.foodSlot) {
          return {
            kind: "troop",
            state: "food_short",
            glyph: character.glyph,
            stateText: "粮不足",
          };
        }
        return { kind: "troop", state: "normal", glyph: character.glyph };
      }
      if (character.charType === "farm") {
        return { kind: "farmer", state: "normal", glyph: character.glyph };
      }
      const generalId = character.generalId;
      if (generalId === null) {
        return { kind: "general", state: "pending", glyph: character.glyph };
      }
      const recipe = config
        .recipeFor(generalId)
        .filter((entry) => entry.required);
      const heldIds = new Set<string>();
      for (const slot of resourceState.barracksSlots) {
        if (slot !== null) heldIds.add(slot);
      }
      const heldRecipe = recipe.filter((entry) => heldIds.has(entry.charId));
      const missingRecipe = recipe.filter((entry) => !heldIds.has(entry.charId));
      const missingGlyphs = missingRecipe
        .map((entry) => config.character(entry.charId)?.glyph ?? "")
        .join("");
      const heldGlyphs = heldRecipe
        .map((entry) => config.character(entry.charId)?.glyph ?? "")
        .join("");
      if (missingRecipe.length === 0) {
        const general = config.general(generalId);
        return {
          kind: "general",
          state: "ready",
          glyph: general?.name ?? heldGlyphs,
          generalId,
          stateText: "可出战",
        };
      }
      return {
        kind: "general",
        state: "pending",
        glyph: heldGlyphs || character.glyph,
        generalId,
        dimGlyph: missingGlyphs,
        stateText: `缺${missingGlyphs} ${heldRecipe.length}/${recipe.length}`,
      };
    }
    const general = config.general(cardId);
    if (general) {
      if (remainingFood < general.foodSlot) {
        return {
          kind: "general",
          state: "food_short",
          glyph: general.name,
          generalId: general.id,
          stateText: "粮不足",
        };
      }
      return {
        kind: "general",
        state: "ready",
        glyph: general.name,
        generalId: general.id,
        stateText: "可出战",
      };
    }
    return null;
  };

  const buildBarracks = (now: number): (PrepCardModel | null)[] => {
    const cards: (PrepCardModel | null)[] = [];
    for (let index = 0; index < resourceState.barracksSlots.length; index += 1) {
      let card = buildCard(index);
      if (card !== null && newEffect && newEffect.slotIndex === index) {
        if (card.state === "pending") {
          card = { ...card, badge: "新" };
        } else if (card.state !== "food_short") {
          card = { ...card, state: "new" };
        }
      }
      if (card !== null && fusedEffect && fusedEffect.slotIndex === index) {
        card = { ...card, state: "fused", stateText: "可出战" };
      }
      if (swapEntry && swapEntry.slotIndex === index) {
        const progress =
          swapEntry.phase === "holding"
            ? clamp((now - swapEntry.startedAt) / PREP_LONG_PRESS_MS, 0, 1)
            : clamp(
                (now - (swapEntry.revealAt - PREP_SWAP_REVEAL_MS)) /
                  PREP_SWAP_REVEAL_MS,
                0,
                1,
              );
        card = {
          kind: card?.kind ?? swapEntry.oldKind,
          state: "swapping",
          glyph: swapEntry.oldGlyph || card?.glyph || "",
          generalId: card?.generalId,
          stateText: "换字中",
          swapProgress: progress,
          selected: selectedSlot === index,
        };
      }
      cards.push(card);
    }
    return cards;
  };

  const buildFarmSlots = (): PrepFarmSlotModel[] => {
    const slots: PrepFarmSlotModel[] = [];
    for (const slot of resourceState.farmSlots) {
      if (slot.farmerId === null || slot.plantedRound === null) {
        slots.push({ state: "empty" });
        continue;
      }
      const producing =
        slot.plantedRound + config.farmFirstYieldDelay <= resourceState.round;
      slots.push(
        producing
          ? { state: "producing", progress: 1, yieldPerRound: 1 }
          : { state: "tilling", progress: 0.5 },
      );
    }
    return slots;
  };

  const buildTokens = (): PrepTokenModel[] => {
    const tokens: PrepTokenModel[] = [...(options.enemyTokens ?? [])].map((token) => ({
      ...token,
    }));
    // Pending/awaiting-entry units are not drawn inside the battlefield window;
    // their count is shown on the ally wall band ("待入场 N").
    for (const entity of resourceState.units) {
      if (!entity.cell) {
        continue;
      }
      const glyph =
        entity.kind === "general"
          ? (config.general(entity.refId)?.name ?? entity.refId).slice(0, 1)
          : (config.characters.find(
              (character) => character.unitId === entity.refId,
            )?.glyph ?? "兵");
      tokens.push({
        col: entity.cell.col,
        row: entity.cell.row,
        glyph,
        side: "ally",
        kind: entity.kind,
        hpRatio: 1,
      });
    }
    return tokens;
  };

  const buildAllyTeam = (): PrepTeamMember[] => {
    const cellEntities = resourceState.units
      .filter((entity) => entity.cell !== null)
      .slice()
      .sort((left, right) => {
        const l = left.cell!;
        const r = right.cell!;
        return r.row - l.row || l.col - r.col;
      });
    const waitingEntities = resourceState.units.filter(
      (entity) => entity.cell === null,
    );
    const members: PrepTeamMember[] = [];
    for (const entity of [...cellEntities, ...waitingEntities]) {
      const glyph =
        entity.kind === "general"
          ? (config.general(entity.refId)?.name ?? entity.refId).slice(0, 1)
          : (config.characters.find(
              (character) => character.unitId === entity.refId,
            )?.glyph ?? "兵");
      const name =
        entity.kind === "general"
          ? (config.general(entity.refId)?.name ?? entity.refId)
          : (config.unit(entity.refId)?.name ?? glyph);
      members.push(
        Object.freeze({
          id: entity.id,
          kind: entity.kind,
          glyph,
          name,
          status: entity.status,
        }),
      );
    }
    return members;
  };

  const buildEnemyPublicTeam = (): PrepTeamMember[] => {
    const tokens = (options.enemyTokens ?? [])
      .filter((token) => token.side === "enemy")
      .slice()
      .sort((left, right) => left.row - right.row || left.col - right.col);
    return tokens.map((token, index) =>
      Object.freeze({
        id: `enemy_public_${index}`,
        kind: token.kind ?? "unit",
        glyph: token.glyph,
        name: token.glyph,
        status: token.kind === "general" ? "awaiting_spawn" : "pending_entry",
      }),
    );
  };

  const buildTeamRoster = (): PrepTeamRoster =>
    Object.freeze({
      ally: Object.freeze(buildAllyTeam()),
      enemy: Object.freeze(buildEnemyPublicTeam()),
    });

  const buildScene = (now: number): PrepSceneModel => {
    expireEffects(now);
    syncMatch(now);
    const matchSnapshot = match ? match.getState() : null;
    const occupied = resourceState.barracksSlots.filter((slot) => slot !== null).length;
    const pendingEntry = resourceState.units.filter(
      (entity) =>
        entity.status === "pending_entry" || entity.status === "awaiting_spawn",
    ).length;
    const farmSlots = buildFarmSlots();
    const barracks = buildBarracks(now);
    const foodShort = barracks.some(
      (card) => card !== null && card.state === "food_short",
    );
    const goldShort = resourceState.gold < config.recruitDrawCostGold;
    syncStateId();
    return normalizePrepScene({
      stateId,
      round: matchSnapshot ? matchSnapshot.round : resourceState.round,
      roundsTotal: matchSnapshot
        ? matchSnapshot.roundsTotal
        : options.roundsTotal ?? 12,
      phaseLabel: lockState === "timeout" ? "超时" : "备战",
      countdownSeconds: matchSnapshot
        ? matchSnapshot.remainingSeconds
        : options.countdownSeconds ?? 30,
      gold: resourceState.gold,
      foodUsed: computeFoodUsed(resourceState),
      foodCap: resourceState.foodCapacityCurrent,
      foodShort,
      goldShort,
      pendingEntry,
      enemyWall: matchSnapshot
        ? {
            hp: matchSnapshot.walls.ai.hp,
            maxHp: matchSnapshot.walls.ai.maxHp,
          }
        : options.enemyWall ?? { hp: 5000, maxHp: 5000 },
      allyWall: matchSnapshot
        ? {
            hp: matchSnapshot.walls.player.hp,
            maxHp: matchSnapshot.walls.player.maxHp,
          }
        : options.allyWall ?? { hp: 5000, maxHp: 5000 },
      farmSlots,
      barracks,
      pageIndex,
      selectedSlot,
      notice: noticeEntry?.notice ?? null,
      lockState,
      tokens: buildTokens(),
      team: buildTeamRoster(),
      recruitCost: config.recruitDrawCostGold,
      swapCost: config.refreshCostGold,
    });
  };

  return {
    config,
    selectedGenerals,
    getResourceState(): SideResourceState {
      if (match) syncMatch();
      return resourceState;
    },
    getLockState(): PrepLockState {
      if (match) syncMatch();
      return lockState;
    },
    getSelectedSlot(): number | null {
      return selectedSlot;
    },
    getPageIndex(): number {
      return pageIndex;
    },
    setPageIndex(index: number): void {
      pageIndex = normalizePageIndex(index);
    },
    getSwapState(): PrepSwapView | null {
      if (!swapEntry) return null;
      return Object.freeze({
        slotIndex: swapEntry.slotIndex,
        phase: swapEntry.phase,
        startedAt: swapEntry.startedAt,
      });
    },
    getHistory(): readonly PrepActionRecord[] {
      return Object.freeze([...history]);
    },
    getLastResult(): PrepActionResult | null {
      return lastResult;
    },
    getScene(now = nowFn()): PrepSceneModel {
      return buildScene(now);
    },
    recruit,
    clickCard,
    clickFarmSlot,
    beginSwap,
    commitSwap,
    cancelSwap,
    lock,
    setLockState,
    advanceRound,
  };
}

export const PREP_ENEMY_PREVIEW_COLS = Object.freeze([
  9, 10, 8, 11, 7, 12, 6, 13, 5, 14, 4, 15, 3, 16, 2, 17, 1, 18, 0, 19,
]);
export const PREP_ENEMY_PREVIEW_ROWS = Object.freeze([4, 3, 2]);

export function buildEnemyPreviewTokens(
  config: BarracksConfig,
  units: readonly DeployedEntity[],
): readonly PrepTokenModel[] {
  const tokens: PrepTokenModel[] = [];
  const used = new Set<string>();
  for (const entity of units) {
    if (entity.cell !== null) used.add(`${entity.cell.col},${entity.cell.row}`);
  }
  let slotCursor = 0;
  for (const entity of units) {
    const glyph =
      entity.kind === "general"
        ? (config.general(entity.refId)?.name ?? entity.refId).slice(0, 1)
        : (config.characters.find(
            (character) => character.unitId === entity.refId,
          )?.glyph ?? "刀");
    if (entity.cell !== null) {
      tokens.push({
        col: entity.cell.col,
        row: entity.cell.row,
        glyph,
        side: "enemy",
        kind: entity.kind,
        hpRatio: 1,
      });
      continue;
    }
    let col = 9;
    let row = 4;
    const attempts = PREP_ENEMY_PREVIEW_COLS.length * PREP_ENEMY_PREVIEW_ROWS.length;
    for (let tries = 0; tries < attempts; tries += 1) {
      const index = slotCursor;
      slotCursor += 1;
      const rowIndex = Math.floor(index / PREP_ENEMY_PREVIEW_COLS.length) %
        PREP_ENEMY_PREVIEW_ROWS.length;
      col = PREP_ENEMY_PREVIEW_COLS[index % PREP_ENEMY_PREVIEW_COLS.length] ?? 9;
      row = PREP_ENEMY_PREVIEW_ROWS[rowIndex] ?? 4;
      const key = `${col},${row}`;
      if (used.has(key)) continue;
      used.add(key);
      break;
    }
    tokens.push({
      col,
      row,
      glyph,
      side: "enemy",
      kind: entity.kind,
      hpRatio: 1,
    });
  }
  return Object.freeze(tokens);
}
export interface PrepActionsPageOptions {
  readonly session: PrepSession;
  readonly theme?: UiTheme;
  readonly preferences?: UiPreferences;
  readonly systemInfo?: PlatformSystemInfo;
  readonly tables?: PrepTables;
  readonly selectedGeneralIds?: readonly string[];
  readonly formationRecipes?: readonly FormationRecipe[];
  readonly loadoutCatalog?: LoadoutCatalog | null;
  readonly rulesModel?: PrepRulesModel;
  readonly mapCamera?: PrepMapCamera | null;
  readonly introHandoff?: boolean;
  readonly introCamera?: boolean;
  readonly skipDrawerAnimation?: boolean;
  readonly onAction?: (event: PrepActionEvent) => void;
  readonly onCameraChange?: (camera: PrepMapCamera) => void;
  readonly onBack?: (source: "tap" | "system") => void;
  readonly onLock?: () => void;
  readonly now?: () => number;
}

export interface PrepRecipePreviewState {
  readonly generalId: string;
  readonly recipe: FormationRecipe | null;
  readonly emptyText: string | null;
  readonly expiresAt: number;
}

export interface PrepActionsPageState {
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
  readonly enemyWall: PrepSceneModel["enemyWall"];
  readonly allyWall: PrepSceneModel["allyWall"];
  readonly pageIndex: number;
  readonly pageCount: number;
  readonly barracksOccupied: number;
  readonly barracksCapacity: number;
  readonly selectedSlot: number | null;
  readonly farmSlotStates: readonly PrepFarmSlotModel["state"][];
  readonly farmYieldCount: number;
  readonly locked: PrepLockState;
  readonly rulesOpen: boolean;
  readonly notice: PrepNoticeModel | null;
  readonly lastAction: string | null;
  readonly actionCount: number;
  readonly lastPageSource: string | null;
  readonly swap: PrepSwapView | null;
  readonly history: readonly PrepActionRecord[];
  readonly lastResult: PrepActionResult | null;
  readonly safeArea: SafeAreaInsets;
  readonly layout: PrepLayout;
  readonly scene: PrepSceneModel;
  readonly mapCamera: PrepMapCamera;
  readonly drawerProgress: number;
  readonly teamBarState: PrepTeamResolvedUIState;
  readonly teamBars: PrepTeamBarsLayout;
  readonly formationRecipes: readonly FormationRecipe[];
  readonly formationRecipeEmptyText: string;
  readonly recipePreview: PrepRecipePreviewState | null;
}

export interface PrepActionsPage extends Page {
  render(frame: RenderContext, options?: PrepRenderOptions): void;
  getSession(): PrepSession;
  getScene(): PrepSceneModel;
  setScene(scene: PrepSceneModel): void;
  getPageIndex(): number;
  setPageIndex(index: number): void;
  getMapCamera(): PrepMapCamera;
  resetMapCamera(): void;
  openRules(): void;
  closeRules(): void;
  getState(): PrepActionsPageState;
}

interface PressState {
  readonly startX: number;
  readonly startY: number;
  readonly startAt: number;
  readonly target: PrepHitTarget | null;
  longPressStarted: boolean;
  recipeSwipeHandled: boolean;
  cancelled: boolean;
}

interface RecipePreviewEntry {
  readonly generalId: string;
  readonly expiresAt: number;
}

export function createPrepActionsPage(
  options: PrepActionsPageOptions,
): PrepActionsPage {
  const session = options.session;
  const theme = options.theme ?? createTheme(options.preferences);
  const selectedGeneralIds = Object.freeze([
    ...(options.selectedGeneralIds ?? session.selectedGenerals),
  ]);
  const formationRecipes = resolvePrepFormationRecipes(
    selectedGeneralIds,
    options.formationRecipes,
    options.loadoutCatalog,
  );
  const formationRecipeEmptyText =
    resolvePrepFormationRecipeEmptyText(selectedGeneralIds);
  const nowFn = options.now ?? Date.now;
  let safeArea: SafeAreaInsets = Object.freeze({
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    contentWidth: LOGICAL_WIDTH,
    contentHeight: 1334,
    logicalHeight: 1334,
    topStart: 88,
    bottomSafe: 32,
  });
  let rulesOpen = false;
  let rulesModel: PrepRulesModel | null = options.rulesModel ?? null;
  let rulesLayout: PrepRulesLayout | null = null;
  let lastAction: string | null = null;
  let actionCount = 0;
  let lastPageSource: string | null = null;
  let suppressNextTap = false;
  let drawerStartedAt: number | null = null;
  let handoffStartedAt: number | null = null;
  let cameraOverride: PrepMapCamera | null = null;
  let allyTeamCollapsed = false;
  let enemyTeamCollapsed = false;
  let handoffActive =
    options.introCamera ?? options.introHandoff === true;
  const activePointers = new Map<
    number,
    { readonly x: number; readonly y: number; readonly onMap: boolean }
  >();
  let mapDrag: {
    readonly pointerId: number;
    readonly startX: number;
    readonly startY: number;
    readonly startZoom: number;
    readonly startPanX: number;
    readonly startPanY: number;
    moved: boolean;
  } | null = null;
  let mapPinch: {
    readonly ids: readonly [number, number];
    readonly startDist: number;
    readonly startZoom: number;
    readonly anchorBaseX: number;
    readonly anchorBaseY: number;
  } | null = null;
  let lastMapTap: { readonly x: number; readonly y: number; readonly at: number } | null = null;

  const drawerProgressAt = (now: number): number => {
    if (theme.preferences.reducedMotion || options.skipDrawerAnimation === true) {
      return 1;
    }
    if (drawerStartedAt === null) drawerStartedAt = now;
    const elapsed = Math.max(0, now - drawerStartedAt);
    return Math.max(0, Math.min(1, elapsed / PREP_DRAWER_MS));
  };
  let press: PressState | null = null;
  let recipePreview: RecipePreviewEntry | null = null;

  const sceneNow = (frameNow?: number): number => {
    if (typeof frameNow === "number" && Number.isFinite(frameNow)) {
      return frameNow;
    }
    if (options.now) return options.now();
    return nowFn();
  };

  const clearRecipePreview = (): void => {
    recipePreview = null;
  };

  const activeRecipePreview = (now: number): RecipePreviewEntry | null => {
    if (recipePreview !== null && now >= recipePreview.expiresAt) {
      recipePreview = null;
    }
    return recipePreview;
  };

  const previewRecipeForTarget = (
    target: PrepHitTarget | null,
    now: number,
  ): boolean => {
    if (!target || target.type !== "card") return false;
    const scene = session.getScene(now);
    const slotIndex = visiblePrepBarracksSlotMap(scene)[target.slotIndex];
    const card = slotIndex === undefined ? null : scene.barracks[slotIndex];
    if (!canPreviewPrepFormationRecipe(card)) return false;
    recipePreview = Object.freeze({
      generalId: card.generalId,
      expiresAt: now + PREP_RECIPE_PREVIEW_MS,
    });
    return true;
  };

  const previewRecipeState = (
    now: number,
    scene: PrepSceneModel,
  ): PrepRecipePreviewState | null => {
    if (rulesOpen || (scene.lockState ?? "none") !== "none") return null;
    const active = activeRecipePreview(now);
    if (active === null) return null;
    const recipe =
      formationRecipes.find((item) => item.generalId === active.generalId) ??
      null;
    return Object.freeze({
      generalId: active.generalId,
      recipe,
      emptyText: recipe === null ? PREP_FORMATION_RECIPE_EMPTY_NO_CONFIG : null,
      expiresAt: active.expiresAt,
    });
  };

  const computeLayout = (now = nowFn()): PrepLayout =>
    computePrepLayoutForScene(theme, session.getScene(now), {
      safeTop: safeArea.topStart,
      safeBottom: safeArea.bottomSafe,
      logicalHeight: safeArea.logicalHeight,
    });

  const teamUIState = (): PrepTeamResolvedUIState => ({
    allyCollapsed: allyTeamCollapsed,
    enemyCollapsed: enemyTeamCollapsed,
  });

  const computeTeamBars = (
    scene: PrepSceneModel,
    layout: PrepLayout,
  ): PrepTeamBarsLayout =>
    computePrepTeamBarsLayout(theme, layout, scene, teamUIState());

  const mapViewportRect = (layout: PrepLayout) => ({
    x: layout.fieldRect.x,
    y: layout.fieldRect.y,
    width: layout.fieldRect.width,
    height: Math.max(0, layout.fieldRect.height - PREP_FARM_ROW_HEIGHT),
  });
  const pointInRect = (
    area: { readonly x: number; readonly y: number; readonly width: number; readonly height: number },
    x: number,
    y: number,
  ): boolean =>
    x >= area.x && x <= area.x + area.width && y >= area.y && y <= area.y + area.height;
  const inMapViewport = (layout: PrepLayout, x: number, y: number): boolean =>
    pointInRect(mapViewportRect(layout), x, y);
  // Locking only disables mutating prep actions; the map stays inspectable.
  const cameraAllowed = (): boolean => !rulesOpen;
  const currentCamera = (
    layout: PrepLayout,
    at: number = nowFn(),
  ): PrepMapCamera => {
    const base = resolvePrepMapCamera(
      layout,
      cameraOverride ?? options.mapCamera ?? null,
    );
    if (!handoffActive) return base;
    // First prep after match success stays at the 200% ally-entry view
    // (matching the intro end camera) until the player moves the camera;
    // it never snaps back to a panorama fit on its own.
    return computePrepEntryFocusCamera(layout);
  };
  const applyCamera = (
    layout: PrepLayout,
    nextZoom: number,
    nextPanX: number,
    nextPanY: number,
    action: string,
  ): PrepMapCamera => {
    const zoom = Math.max(
      PREP_MAP_ZOOM_MIN,
      Math.min(PREP_MAP_ZOOM_MAX, nextZoom),
    );
    const bounded = clampPrepMapPan(layout, zoom, nextPanX, nextPanY);
    const next = Object.freeze({
      zoom,
      panX: bounded.panX,
      panY: bounded.panY,
    });
    handoffActive = false;
    cameraOverride = next;
    lastAction = action;
    options.onCameraChange?.(next);
    return next;
  };
  const beginMapPinch = (layout: PrepLayout): void => {
    const entries = [...activePointers.entries()];
    const first = entries[0];
    const second = entries[1];
    if (first === undefined || second === undefined) {
      mapPinch = null;
      return;
    }
    const p1 = first[1];
    const p2 = second[1];
    const midX = (p1.x + p2.x) / 2;
    const midY = (p1.y + p2.y) / 2;
    const dist = Math.max(1, Math.hypot(p1.x - p2.x, p1.y - p2.y));
    const camera = currentCamera(layout);
    const stageCx = layout.stageRect.x + layout.stageRect.width / 2;
    const stageCy = layout.stageRect.y + layout.stageRect.height / 2;
    mapPinch = {
      ids: [first[0], second[0]],
      startDist: dist,
      startZoom: camera.zoom,
      anchorBaseX: (midX - stageCx - camera.panX) / camera.zoom,
      anchorBaseY: (midY - stageCy - camera.panY) / camera.zoom,
    };
    mapDrag = null;
    suppressNextTap = true;
    if (press !== null && !press.cancelled) {
      press.cancelled = true;
    }
  };
  const updateMapPinch = (layout: PrepLayout): void => {
    if (mapPinch === null) return;
    const first = activePointers.get(mapPinch.ids[0]);
    const second = activePointers.get(mapPinch.ids[1]);
    if (first === undefined || second === undefined) return;
    const midX = (first.x + second.x) / 2;
    const midY = (first.y + second.y) / 2;
    const dist = Math.max(1, Math.hypot(first.x - second.x, first.y - second.y));
    const nextZoom = Math.max(
      PREP_MAP_ZOOM_MIN,
      Math.min(PREP_MAP_ZOOM_MAX, mapPinch.startZoom * (dist / mapPinch.startDist)),
    );
    const stageCx = layout.stageRect.x + layout.stageRect.width / 2;
    const stageCy = layout.stageRect.y + layout.stageRect.height / 2;
    const desiredPanX = midX - stageCx - mapPinch.anchorBaseX * nextZoom;
    const desiredPanY = midY - stageCy - mapPinch.anchorBaseY * nextZoom;
    applyCamera(layout, nextZoom, desiredPanX, desiredPanY, "pinch-zoom");
  };
  const resetMapCamera = (): void => {
    const layout = computeLayout();
    const next = resolvePrepMapCamera(layout, computePrepDefaultMapCamera(layout));
    handoffActive = false;
    cameraOverride = next;
    lastAction = "camera-reset";
    options.onCameraChange?.(next);
  };

  const emit = (event: PrepActionEvent): void => {
    lastAction = event.type;
    actionCount += 1;
    options.onAction?.(event);
  };

  const ensureRulesModel = (): PrepRulesModel => {
    if (rulesModel === null) {
      rulesModel = buildPrepRulesModel(
        options.tables,
        options.selectedGeneralIds ?? session.selectedGenerals,
      );
    }
    return rulesModel;
  };

  const ensureRulesLayout = (): PrepRulesLayout => {
    rulesLayout = computePrepRulesLayout(theme, ensureRulesModel(), {
      safeTop: safeArea.topStart,
      safeBottom: safeArea.bottomSafe,
      logicalHeight: safeArea.logicalHeight,
    });
    return rulesLayout;
  };

  const openRules = (): void => {
    clearRecipePreview();
    rulesOpen = true;
    ensureRulesLayout();
  };

  const closeRules = (): void => {
    rulesOpen = false;
  };

  const handleTap = (input: TouchInput, now: number): boolean => {
    clearRecipePreview();
    if (rulesOpen) {
      if (!rulesLayout) ensureRulesLayout();
      const layout = rulesLayout!;
      const closeHit = hitTestPrepRules(layout, input.x, input.y);
      if (closeHit === "close" || closeHit === "backdrop") {
        closeRules();
        return true;
      }
      if (hitTestPrepRulesCloseButton(layout, input.x, input.y)) {
        closeRules();
        return true;
      }
      return true;
    }
    const layout = computeLayout(now);
    const bars = computeTeamBars(session.getScene(now), layout);
    const teamTarget = hitTestPrepTeamBars(bars, input.x, input.y);
    if (teamTarget?.type === "team-bar-toggle") {
      if (teamTarget.side === "ally") {
        allyTeamCollapsed = !allyTeamCollapsed;
      } else {
        enemyTeamCollapsed = !enemyTeamCollapsed;
      }
      lastAction = "team-bar-toggle";
      return true;
    }
    if (isPrepTeamBarPoint(bars, input.x, input.y)) {
      return true;
    }
    const pageIndex = session.getPageIndex();
    const target = hitTestPrep(layout, pageIndex, input.x, input.y);
    if (!target) {
      if (cameraAllowed() && inMapViewport(layout, input.x, input.y)) {
        const at = Number.isFinite(input.timestamp) ? input.timestamp : now;
        if (
          lastMapTap !== null &&
          at - lastMapTap.at >= 0 &&
          at - lastMapTap.at <= 320 &&
          Math.hypot(input.x - lastMapTap.x, input.y - lastMapTap.y) <= 28
        ) {
          lastMapTap = null;
          resetMapCamera();
          return true;
        }
        lastMapTap = { x: input.x, y: input.y, at };
        return true;
      }
      lastMapTap = null;
      return false;
    }
    lastMapTap = null;
    if (target.type === "back") {
      emit({ type: "back", source: "tap", stateId: session.getScene(now).stateId });
      options.onBack?.("tap");
      return true;
    }
    if (session.getLockState() !== "none") {
      return true;
    }
    switch (target.type) {
      case "tech":
        emit({ type: "tech", source: "tap", stateId: session.getScene(now).stateId });
        return true;
      case "settings":
        emit({ type: "settings", source: "tap", stateId: session.getScene(now).stateId });
        return true;
      case "recruit": {
        session.recruit(now);
        const scene = session.getScene(now);
        emit({
          type: "recruit",
          source: "tap",
          pageIndex,
          stateId: scene.stateId,
        });
        return true;
      }
      case "lock": {
        session.lock(now);
        const scene = session.getScene(now);
        emit({
          type: "lock",
          source: "tap",
          pageIndex,
          stateId: scene.stateId,
        });
        options.onLock?.();
        return true;
      }
      case "rules":
        openRules();
        return true;
      case "card": {
        const sceneBefore = session.getScene(now);
        const actualSlot = visiblePrepBarracksSlotMap(sceneBefore)[target.slotIndex];
        const card = actualSlot === undefined ? null : sceneBefore.barracks[actualSlot];
        if (!card || actualSlot === undefined) return true;
        session.clickCard(actualSlot, now);
        const scene = session.getScene(now);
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
        const slot = session.getScene(now).farmSlots[target.slotIndex];
        if (!slot) return true;
        session.clickFarmSlot(target.slotIndex, now);
        const scene = session.getScene(now);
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
        return true;
    }
  };

  const handleLongPress = (input: TouchInput, now: number): boolean => {
    clearRecipePreview();
    if (rulesOpen || !press) return true;
    if (session.getLockState() !== "none") return true;
    const barLayout = computeTeamBars(
      session.getScene(now),
      computeLayout(now),
    );
    if (isPrepTeamBarPoint(barLayout, input.x, input.y)) return true;
    if (press.cancelled) return true;
    if (!press.target || press.target.type !== "card") return true;
    const elapsed =
      typeof input.durationMs === "number" && input.durationMs > 0
        ? input.durationMs
        : input.timestamp - press.startAt;
    if (elapsed < PREP_LONG_PRESS_MS) return true;
    const sceneBefore = session.getScene(now);
    const slotIndex = visiblePrepBarracksSlotMap(sceneBefore)[press.target.slotIndex];
    const card = slotIndex === undefined ? null : sceneBefore.barracks[slotIndex];
    if (slotIndex === undefined) return true;
    if (!card) return true;
    const result = session.beginSwap(slotIndex, now);
    if (result.ok) {
      press.longPressStarted = true;
      const scene = session.getScene(now);
      emit({
        type: "card-long-press",
        source: "longPress",
        slotIndex,
        pageIndex: session.getPageIndex(),
        stateId: scene.stateId,
      });
    }
    return true;
  };

  const handleStart = (input: TouchInput, now: number): boolean => {
    if (rulesOpen) return true;
    clearRecipePreview();
    const layout = computeLayout(now);
    const bars = computeTeamBars(session.getScene(now), layout);
    const onTeamBar = isPrepTeamBarPoint(bars, input.x, input.y);
    const canCamera = cameraAllowed();
    const onMap = !onTeamBar && inMapViewport(layout, input.x, input.y);
    activePointers.set(input.pointerId, {
      x: input.x,
      y: input.y,
      onMap,
    });
    if (
      canCamera &&
      activePointers.size === 1 &&
      onMap
    ) {
      const camera = currentCamera(layout);
      mapDrag = {
        pointerId: input.pointerId,
        startX: input.x,
        startY: input.y,
        startZoom: camera.zoom,
        startPanX: camera.panX,
        startPanY: camera.panY,
        moved: false,
      };
    }
    if (
      canCamera &&
      activePointers.size === 2 &&
      [...activePointers.values()].some((pointer) => pointer.onMap)
    ) {
      beginMapPinch(layout);
      return true;
    }
    if (activePointers.size > 1) {
      if (press !== null && !press.cancelled) {
        press.cancelled = true;
      }
      return true;
    }
    const target = onTeamBar
      ? null
      : hitTestPrep(
          layout,
          session.getPageIndex(),
          input.x,
          input.y,
        );
    press = {
      startX: input.x,
      startY: input.y,
      startAt: input.timestamp,
      target,
      longPressStarted: false,
      recipeSwipeHandled: false,
      cancelled: false,
    };
    suppressNextTap = false;
    return true;
  };

  const handleMove = (input: TouchInput, now: number): boolean => {
    const existing = activePointers.get(input.pointerId);
    if (existing !== undefined) {
      activePointers.set(input.pointerId, {
        x: input.x,
        y: input.y,
        onMap: existing.onMap,
      });
    }
    if (mapPinch !== null) {
      const layout = computeLayout(now);
      updateMapPinch(layout);
      return true;
    }
    if (mapDrag !== null && mapDrag.pointerId === input.pointerId) {
      const dx = input.x - mapDrag.startX;
      const dy = input.y - mapDrag.startY;
      if (!mapDrag.moved && Math.hypot(dx, dy) < 8) return true;
      mapDrag.moved = true;
      suppressNextTap = true;
      const layout = computeLayout(now);
      applyCamera(
        layout,
        mapDrag.startZoom,
        mapDrag.startPanX + dx,
        mapDrag.startPanY + dy,
        "pan",
      );
      if (press !== null && !press.cancelled) {
        press.cancelled = true;
      }
      if (press?.longPressStarted) {
        press.longPressStarted = false;
        session.cancelSwap(now);
      }
      return true;
    }
    if (!press) return true;
    const dx = input.x - press.startX;
    const dy = input.y - press.startY;
    if (Math.hypot(dx, dy) <= PREP_POINTER_MOVE_TOLERANCE) return true;
    if (
      !press.longPressStarted &&
      !press.recipeSwipeHandled &&
      press.target?.type === "card" &&
      dy <= -PREP_SWIPE_THRESHOLD &&
      Math.abs(dy) >= Math.abs(dx) * 1.2 &&
      previewRecipeForTarget(press.target, now)
    ) {
      press.recipeSwipeHandled = true;
      press.cancelled = true;
      suppressNextTap = true;
      return true;
    }
    press.cancelled = true;
    if (press.longPressStarted) {
      press.longPressStarted = false;
      session.cancelSwap(now);
    }
    return true;
  };

  const handleCancel = (input: TouchInput, now: number): boolean => {
    activePointers.delete(input.pointerId);
    if (mapPinch !== null) {
      mapPinch = null;
      suppressNextTap = true;
    }
    if (mapDrag !== null && mapDrag.pointerId === input.pointerId) {
      if (mapDrag.moved) suppressNextTap = true;
      mapDrag = null;
    }
    if (press?.longPressStarted) {
      session.cancelSwap(now);
    }
    press = null;
    return true;
  };

  const handleEnd = (input: TouchInput, now: number): boolean => {
    if (rulesOpen) {
      press = null;
      return true;
    }
    activePointers.delete(input.pointerId);
    if (mapPinch !== null) {
      mapPinch = null;
      mapDrag = null;
      suppressNextTap = true;
      if (press?.longPressStarted) {
        press.longPressStarted = false;
        session.cancelSwap(now);
      }
      press = null;
      return true;
    }
    if (mapDrag !== null && mapDrag.pointerId === input.pointerId) {
      const moved = mapDrag.moved;
      mapDrag = null;
      if (moved) {
        suppressNextTap = true;
        if (press?.longPressStarted) {
          press.longPressStarted = false;
          session.cancelSwap(now);
        }
        press = null;
        return true;
      }
    }
    const active = press;
    if (!active) return true;
    press = null;
    if (active.recipeSwipeHandled) return true;
    if (active.longPressStarted) {
      session.commitSwap(now);
      return true;
    }
    if (
      !active.cancelled &&
      active.target !== null &&
      active.target.type === "card" &&
      input.timestamp - active.startAt >= PREP_LONG_PRESS_MS
    ) {
      const sceneBefore = session.getScene(now);
      const slotIndex = visiblePrepBarracksSlotMap(sceneBefore)[active.target.slotIndex];
      const card = slotIndex === undefined ? null : sceneBefore.barracks[slotIndex];
      if (slotIndex === undefined) return true;
      if (card) {
        const begun = session.beginSwap(slotIndex, now);
        if (begun.ok) {
          session.commitSwap(now);
          emit({
            type: "card-long-press",
            source: "longPress",
            slotIndex,
            pageIndex: session.getPageIndex(),
            stateId: session.getScene(now).stateId,
          });
        }
      }
    }
    return true;
  };

  const page: PrepActionsPage = {
    id: PREP_PAGE_ID,
    onEnter() {
      if (drawerStartedAt === null) drawerStartedAt = nowFn();
      if (handoffStartedAt === null) handoffStartedAt = nowFn();
    },
    render(frame: RenderContext, renderOptions: PrepRenderOptions = {}) {
      safeArea = computeSafeAreaInsets(options.systemInfo, frame.viewport);
      const now = sceneNow(frame.now);
      const scene = session.getScene(now);
      const layout = computePrepLayoutForScene(theme, scene, {
        safeTop: safeArea.topStart,
        safeBottom: safeArea.bottomSafe,
        logicalHeight: safeArea.logicalHeight,
      });
      const mapCamera = currentCamera(layout, now);
      const drawerProgress =
        typeof renderOptions.drawerProgressOverride === "number" &&
        Number.isFinite(renderOptions.drawerProgressOverride)
          ? Math.max(0, Math.min(1, renderOptions.drawerProgressOverride))
          : drawerProgressAt(now);
      const previewState = previewRecipeState(now, scene);
      const previewRecipes =
        renderOptions.formationRecipes ??
        (previewState?.recipe ? [previewState.recipe] : []);
      const previewEmptyText =
        renderOptions.formationRecipeEmptyText !== undefined
          ? renderOptions.formationRecipeEmptyText
          : previewState?.emptyText ?? null;
      let handoffFade = 1;
      if (options.introHandoff === true) {
        if (handoffStartedAt === null) handoffStartedAt = now;
        const duration = theme.preferences.reducedMotion
          ? PREP_HANDOFF_FADE_REDUCED_MS
          : PREP_HANDOFF_FADE_MS;
        const raw = Math.max(0, (now - handoffStartedAt) / Math.max(1, duration));
        handoffFade = raw >= 1 ? 1 : easeOutCubic(raw);
      }
      drawPrep(
        frame.context,
        theme,
        layout,
        scene,
        session.getPageIndex(),
        mapCamera,
        drawerProgress,
        computeTeamBars(scene, layout),
        {
          ...renderOptions,
          handoffFade,
          suppressLockedCover: true,
          formationRecipes: previewRecipes,
          formationRecipeEmptyText: previewEmptyText,
        },
      );
      if (rulesOpen && renderOptions.suppressRulesModal !== true) {
        const model = ensureRulesModel();
        const modalLayout = ensureRulesLayout();
        drawPrepRulesModal(frame.context, theme, model, modalLayout);
      }
    },
    onInput(input: TouchInput) {
      const now = options.now ? options.now() : nowFn();
      if (input.type === "start") {
        return handleStart(input, now);
      }
      if (input.type === "move") {
        return handleMove(input, now);
      }
      if (input.type === "cancel") {
        return handleCancel(input, now);
      }
      if (input.type === "end") {
        return handleEnd(input, now);
      }
      if (input.type === "longPress") {
        return handleLongPress(input, now);
      }
      if (input.type === "tap") {
        if (rulesOpen) {
          return handleTap(input, now);
        }
        if (suppressNextTap) {
          suppressNextTap = false;
          return true;
        }
        return handleTap(input, now);
      }
      return false;
    },
    update(_deltaMs: number, at: number) {
      void at;
    },
    handleBack() {
      clearRecipePreview();
      if (rulesOpen) {
        closeRules();
        return true;
      }
      emit({ type: "back", source: "system", stateId: session.getScene(nowFn()).stateId });
      options.onBack?.("system");
      return options.onAction !== undefined || options.onBack !== undefined;
    },
    getSession() {
      return session;
    },
    getScene() {
      return session.getScene(nowFn());
    },
    setScene(scene: PrepSceneModel) {
      clearRecipePreview();
      void scene;
    },
    getPageIndex() {
      return session.getPageIndex();
    },
    setPageIndex(index: number) {
      clearRecipePreview();
      session.setPageIndex(index);
    },
    getMapCamera() {
      return currentCamera(computeLayout());
    },
    resetMapCamera,
    openRules,
    closeRules,
    getState() {
      const now = nowFn();
      const scene = session.getScene(now);
      const layout = computePrepLayoutForScene(theme, scene, {
        safeTop: safeArea.topStart,
        safeBottom: safeArea.bottomSafe,
        logicalHeight: safeArea.logicalHeight,
      });
      const countdown = resolveCountdownFromScene(scene);
      const teamBars = computeTeamBars(scene, layout);
      let occupied = 0;
      for (const card of scene.barracks) {
        if (card !== null) occupied += 1;
      }
      const previewState = previewRecipeState(now, scene);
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
        pageIndex: session.getPageIndex(),
        pageCount: PREP_BARRACKS_PAGE_COUNT,
        barracksOccupied: occupied,
        barracksCapacity: PREP_BARRACKS_PAGE_SIZE * PREP_BARRACKS_PAGE_COUNT,
        selectedSlot: session.getSelectedSlot(),
        farmSlotStates: scene.farmSlots.map((slot) => slot.state),
        farmYieldCount: scene.farmSlots.reduce(
          (total, slot) =>
            total + (slot.state === "producing" ? slot.yieldPerRound ?? 1 : 0),
          0,
        ),
        locked: session.getLockState(),
        rulesOpen,
        notice: scene.notice ?? null,
        lastAction,
        actionCount,
        lastPageSource,
        swap: session.getSwapState(),
        history: session.getHistory(),
        lastResult: session.getLastResult(),
        safeArea,
        layout,
        scene,
        mapCamera: currentCamera(layout),
        drawerProgress: drawerProgressAt(now),
        teamBarState: Object.freeze(teamUIState()),
        teamBars,
        formationRecipes,
        formationRecipeEmptyText,
        recipePreview: previewState,
      });
    },
  };
  return page;
}

function resolveCountdownFromScene(scene: PrepSceneModel): {
  readonly text: string;
  readonly urgent: boolean;
} {
  const lockState = scene.lockState ?? "none";
  if (lockState !== "none") return { text: "—", urgent: false };
  const seconds = Math.max(0, Math.floor(scene.countdownSeconds));
  return {
    text: `${String(seconds).padStart(2, "0")}s`,
    urgent: seconds <= 5,
  };
}

export function openPrepActionsPage(
  app: AppShell,
  options: PrepActionsPageOptions,
): PrepActionsPage {
  const page = createPrepActionsPage(options);
  app.pushPage(page);
  return page;
}

export { PREP_RULES_TITLE };
