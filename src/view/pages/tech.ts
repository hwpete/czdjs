import type { AppShell } from "../../app/index.ts";
import { easeOutCubic } from "../../app/motion.ts";
import type { Page, RenderContext, TouchInput } from "../../app/types.ts";
import {
  closeTechPanel,
  commitTechOnLock,
  confirmTech,
  drawTechOffer,
  formatEffectValue,
  previewTechChoice,
  resolveTechDeadline,
  setProvisionalTech,
} from "../../core/tech/index.ts";
import type {
  DrawTechOfferResult,
  ProvisionalTechResult,
  SelectedTech,
  SideTechState,
  TechAppliedResult,
  TechConfig,
  TechDelta,
  TechDirection,
  TechEffectType,
  TechFailure,
  TechOffer,
  TechOption,
  TechPreviewResult,
  TechTrigger,
} from "../../core/tech/index.ts";
import type { Xorshift32Stream } from "../../core/rng/index.ts";
import type {
  PlatformCanvas2DContext,
  PlatformSystemInfo,
} from "../../platform/types.ts";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../canvas/viewport.ts";
import { drawButton, drawPressTint, hitTestButton } from "../ui/button.ts";
import {
  drawUiIcon,
  drawUiNineSlice,
  drawUiSprite,
  techIconKeyFor,
} from "../ui/assets.ts";
import {
  drawDashedRect,
  drawText,
  estimateTextWidth,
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
import {
  OVERLAY_MASK_ALPHA,
  createTheme,
  token,
} from "../ui/tokens.ts";
import type { UiPreferences, UiTheme } from "../ui/tokens.ts";
import {
  computePrepLayoutForScene,
  createDefaultPrepScene,
  drawPrep,
} from "./prep.ts";
import type { PrepMapCamera, PrepSceneModel, PrepTables } from "./prep.ts";

export const TECH_CHOICE_SCREEN_ID = "SCR-06" as const;
export const TECH_CHOICE_PAGE_ID = "SCR-06" as const;
export const TECH_DETAIL_OVERLAY_ID = "OVL-05" as const;
export const TECH_DETAIL_MOTION_MS = 160 as const;
export const TECH_SHEET_IN_MS = 240 as const;
export const TECH_VEIL_ALPHA = 0.35 as const;

export const TECH_CHOICE_TOP_BAR_HEIGHT = 88;
export const TECH_PANEL_X = 12;
export const TECH_PANEL_WIDTH = 726;
export const TECH_PANEL_PADDING = 14;
export const TECH_CARD_WIDTH = 224;
export const TECH_CARD_HEIGHT = 240;
export const TECH_CARD_HEIGHT_LARGE_TEXT = 276;
export const TECH_CARD_GAP = 13;
export const TECH_CONFIRM_HEIGHT = 88;
export const TECH_ACTION_HEIGHT = 88;
export const TECH_CLOSE_VISUAL_SIZE = 48;
export const TECH_BANNER_HEIGHT = 44;
export const TECH_DETAIL_WIDTH = 590;
export const TECH_DETAIL_PADDING = 20;
export const TECH_DETAIL_ROW_HEIGHT = 46;
export const TECH_DETAIL_CLOSE_VISUAL_SIZE = 48;

export const TECH_CHOICE_TITLE = "选择科技";
export const TECH_CONFIRM_LABEL = "确认科技并锁定本回合";
export const TECH_CONFIRMED_LABEL = "已确认";
export const TECH_DEFAULT_BADGE = "默认";
export const TECH_PROVISIONAL_BADGE = "暂选";
export const TECH_CONFIRMED_BADGE = "已确认";
export const TECH_DETAIL_LABEL = "详情 ›";
export const TECH_DEFAULT_HINT = "默认项：未选时自动采用";
export const TECH_CONFIRMED_HINT = "已确认，不可改选";
export const TECH_FOOTNOTE_CONFIRM = "确认后立即锁定本回合，不可改选";
export const TECH_FOOTNOTE_CLOSE = "关闭不确认，倒计时继续 · 到点自动采用暂选/默认项";
export const TECH_FOOTNOTE_CONFIRMED = "本轮科技已生效，不可改选";
export const TECH_FOOTNOTE_CONFIRMED_CLOSE =
  "关闭面板返回备战 · 已选科技可在只读页查看";
export const TECH_POOL_SHORT_NOTICE = "本轮可选科技不足";
export const TECH_POOL_EMPTY_NOTICE = "本回合跳过科技";
export const TECH_DETAIL_CLOSE_HINT =
  "点空白或关闭收起 · 关闭 ≠ 确认/放弃，计时不重置";
export const TECH_DETAIL_TITLE = "科技详情";
export const TECH_DETAIL_CLOSE_LABEL = "关闭";
export const TECH_CONFIRMED_ALREADY_HINT = "已确认，不可改选";
export const TECH_ALREADY_CONFIRMED_NOTICE = "科技已确认，不可改选";
export const TECH_PANEL_CLOSED_NOTICE = "";

export const TECH_DIRECTION_LABELS: Readonly<Record<TechDirection, string>> =
  Object.freeze({
    military: "军事",
    agriculture: "农业",
    defense: "城防",
    generic: "通用",
  });

export const TECH_EFFECT_LABELS: Readonly<Record<TechEffectType, string>> =
  Object.freeze({
    attack_pct: "攻击",
    hp_pct: "生命",
    farm_yield_add: "屯田产粮",
    farm_slot_add: "屯田位",
    food_cap_add: "粮食上限",
    wall_damage_reduce: "城墙减伤",
    wall_shield_add: "城墙护盾",
    wall_regen_per_round: "每轮修墙",
    wall_damage_bonus_pct: "对墙增伤",
    gold_per_round_add: "每回合金币",
  });

const UNIT_NAME_FALLBACKS: Readonly<Record<string, string>> = Object.freeze({
  unit_daodun: "刀盾兵",
  unit_changqiang: "长枪兵",
  unit_gongbing: "弓兵",
  unit_qibing: "骑兵",
});

export type TechTableRows = Readonly<
  Record<string, readonly Record<string, unknown>[]>
>;

export interface TechTextSegment {
  readonly text: string;
}

export function techDirectionLabel(direction: TechDirection): string {
  return TECH_DIRECTION_LABELS[direction] ?? direction;
}

export function techTierText(tier: number): string {
  return `T${tier}`;
}

export function techDirectionTierText(
  direction: TechDirection,
  tier: number,
): string {
  return `${techDirectionLabel(direction)} · ${techTierText(tier)}`;
}

export function formatTechEffectText(
  effectType: TechEffectType,
  effectValue: number,
): string {
  const label = TECH_EFFECT_LABELS[effectType] ?? effectType;
  return `${label} +${formatEffectValue(effectType, effectValue)}`;
}

export function buildTechUnitNameMap(
  tables?: PrepTables,
): ReadonlyMap<string, string> {
  const names = new Map<string, string>();
  for (const [id, fallback] of Object.entries(UNIT_NAME_FALLBACKS)) {
    names.set(id, fallback);
  }
  const units = tables?.units;
  if (Array.isArray(units)) {
    for (const row of units) {
      if (
        typeof row.id === "string" &&
        typeof row.name === "string" &&
        row.name.length > 0
      ) {
        names.set(row.id, row.name);
      }
    }
  }
  return names;
}

export interface TechEffectSource {
  readonly effectType: TechEffectType;
  readonly effectValue: number;
  readonly appliesTo: string | null;
}

export function resolveTechTargetLabel(
  source: TechEffectSource,
  unitNames?: ReadonlyMap<string, string>,
): string {
  switch (source.effectType) {
    case "attack_pct":
    case "hp_pct":
    case "wall_damage_bonus_pct": {
      if (source.appliesTo === null) return "己方全局";
      if (source.appliesTo === "tag:all") return "全体己方兵种";
      if (source.appliesTo.startsWith("tag:")) {
        const tag = source.appliesTo.slice(4);
        const labels: Record<string, string> = { ranged: "远程兵种", shield: "盾兵", pierce: "穿刺兵种", cavalry: "骑兵", siege: "攻城兵种" };
        return labels[tag] ?? source.appliesTo;
      }
      return (
        unitNames?.get(source.appliesTo) ??
        UNIT_NAME_FALLBACKS[source.appliesTo] ??
        source.appliesTo
      );
    }
    case "farm_yield_add":
    case "farm_slot_add":
      return "屯田位";
    case "wall_damage_reduce":
    case "wall_shield_add":
    case "wall_regen_per_round":
      return "己方城墙";
    case "food_cap_add":
    case "gold_per_round_add":
    default:
      return "己方全局";
  }
}

export function techTargetText(targetLabel: string): string {
  return `对象 ${targetLabel}`;
}

export function buildTechOfferView(
  config: TechConfig,
  state: SideTechState,
  tables?: PrepTables,
): readonly TechCardView[] {
  const offer = state.offer;
  if (!offer) return Object.freeze([]);
  const unitNames = buildTechUnitNameMap(tables);
  const views: TechCardView[] = [];
  for (const option of offer.options) {
    views.push(buildTechCardView(config, state, option, unitNames));
  }
  return Object.freeze(views);
}

export function buildTechCardView(
  config: TechConfig,
  state: SideTechState,
  option: TechOption,
  unitNames: ReadonlyMap<string, string> = buildTechUnitNameMap(),
): TechCardView {
  const confirmed = state.confirmedOptionId !== null;
  let cardState: TechCardState;
  if (confirmed) {
    cardState =
      state.confirmedOptionId === option.optionId ? "confirmed" : "disabled";
  } else if (state.provisionalOptionId === option.optionId) {
    cardState = "provisional";
  } else {
    cardState = "normal";
  }
  const previous =
    option.currentTier > 0
      ? config.rowForTier(option.familyId, option.currentTier)
      : null;
  const previousValue = previous?.effectValue ?? 0;
  const delta = option.effectValue - previousValue;
  const absDelta = Math.abs(delta);
  const sign = delta > 0 ? "+" : delta < 0 ? "-" : "";
  const deltaText =
    delta === 0
      ? "±0"
      : `${sign}${formatEffectValue(option.effectType, absDelta)}`;
  const tierChangeText =
    option.currentTier === 0
      ? `未拥有 → ${techTierText(option.tier)}`
      : `当前 T${option.currentTier} → ${techTierText(option.tier)}（替换旧档）`;
  const targetLabel = resolveTechTargetLabel(option, unitNames);
  return Object.freeze({
    optionId: option.optionId,
    techId: option.techId,
    familyId: option.familyId,
    name: option.name,
    glyph: option.name.slice(0, 1),
    direction: option.direction,
    directionLabel: techDirectionLabel(option.direction),
    tier: option.tier,
    tierText: techTierText(option.tier),
    directionTierText: techDirectionTierText(option.direction, option.tier),
    effectText: formatTechEffectText(option.effectType, option.effectValue),
    targetLabel,
    targetText: techTargetText(targetLabel),
    isDefault: option.isDefault,
    state: cardState,
    currentTier: option.currentTier,
    upgrade: option.currentTier > 0,
    tierChangeText,
    deltaText,
    effectType: option.effectType,
    effectValue: option.effectValue,
    appliesTo: option.appliesTo,
  });
}

export type TechCardState = "normal" | "provisional" | "confirmed" | "disabled";

export interface TechCardView {
  readonly optionId: string;
  readonly techId: string;
  readonly familyId: string;
  readonly name: string;
  readonly glyph: string;
  readonly direction: TechDirection;
  readonly directionLabel: string;
  readonly tier: number;
  readonly tierText: string;
  readonly directionTierText: string;
  readonly effectText: string;
  readonly targetLabel: string;
  readonly targetText: string;
  readonly isDefault: boolean;
  readonly state: TechCardState;
  readonly currentTier: number;
  readonly upgrade: boolean;
  readonly tierChangeText: string;
  readonly deltaText: string;
  readonly effectType: TechEffectType;
  readonly effectValue: number;
  readonly appliesTo: string | null;
}

export interface TechNotice {
  readonly tone: "info" | "success" | "warning";
  readonly text: string;
}

export interface TechResolution {
  readonly trigger: TechTrigger;
  readonly applied: boolean;
  readonly usedProvisional: boolean;
  readonly tech: TechDelta | null;
}

export type TechSessionEvent =
  | {
      readonly type: "offered";
      readonly round: number;
      readonly optionCount: number;
    }
  | { readonly type: "provisional"; readonly optionId: string | null }
  | {
      readonly type: "confirmed";
      readonly trigger: TechTrigger;
      readonly applied: boolean;
      readonly alreadyConfirmed: boolean;
      readonly tech: TechDelta | null;
      readonly message: string | null;
    }
  | { readonly type: "closed" }
  | { readonly type: "reopened" };

export interface TechSessionOptions {
  readonly config: TechConfig;
  readonly state?: SideTechState;
  readonly onEvent?: (event: TechSessionEvent) => void;
}

export interface TechSession {
  getConfig(): TechConfig;
  getState(): SideTechState;
  setState(state: SideTechState): void;
  getNotice(): TechNotice | null;
  clearNotice(): void;
  setNotice(notice: TechNotice | null): void;
  getLastResolution(): TechResolution | null;
  openRound(round: number, stream: Xorshift32Stream): DrawTechOfferResult;
  select(optionId: string | null): ProvisionalTechResult;
  preview(optionId: string): TechPreviewResult;
  confirm(optionId?: string): TechAppliedResult;
  closePanel(): SideTechState;
  reopenPanel(): SideTechState;
  commitOnLock(): TechAppliedResult;
  resolveDeadline(): TechAppliedResult;
}

function failureText(failure: TechFailure): string {
  if (failure.code === "ALREADY_CONFIRMED") return TECH_ALREADY_CONFIRMED_NOTICE;
  if (failure.code === "NO_OFFER") return "当前没有可确认的科技";
  if (failure.code === "NO_DEFAULT") return "本轮没有可选科技";
  return failure.message;
}

function confirmMessage(
  trigger: TechTrigger,
  tech: TechDelta,
  usedProvisional: boolean,
): string {
  if (trigger === "timeout") {
    return usedProvisional
      ? `已自动确认暂选科技：${tech.name}`
      : `已应用默认项：${tech.name}`;
  }
  if (trigger === "lock") {
    return usedProvisional
      ? `已随锁定确认暂选科技：${tech.name}`
      : `已随锁定应用默认项：${tech.name}`;
  }
  return `已确认科技：${tech.name}`;
}

export function createTechSession(options: TechSessionOptions): TechSession {
  const config = options.config;
  let state: SideTechState = options.state ?? {
    selected: Object.freeze({}),
    activeRound: null,
    offer: null,
    provisionalOptionId: null,
    confirmedOptionId: null,
    panelClosed: false,
    wallShieldQuota: 0,
    wallShieldRemaining: 0,
  };
  let notice: TechNotice | null = null;
  let lastResolution: TechResolution | null = null;

  const emit = (event: TechSessionEvent): void => {
    options.onEvent?.(event);
  };

  const applyResolution = (
    trigger: "lock" | "timeout",
    result: TechAppliedResult,
    before: SideTechState,
  ): TechAppliedResult => {
    if (!result.ok) {
      notice = { tone: "warning", text: failureText(result) };
      return result;
    }
    state = result.state;
    if (result.applied && result.tech) {
      const usedProvisional =
        before.provisionalOptionId !== null &&
        before.provisionalOptionId === result.tech.techId;
      const message = confirmMessage(trigger, result.tech, usedProvisional);
      notice = { tone: "success", text: message };
      lastResolution = Object.freeze({
        trigger,
        applied: true,
        usedProvisional,
        tech: result.tech,
      });
      emit({
        type: "confirmed",
        trigger,
        applied: true,
        alreadyConfirmed: false,
        tech: result.tech,
        message,
      });
      return result;
    }
    if (result.alreadyConfirmed) {
      lastResolution = Object.freeze({
        trigger,
        applied: false,
        usedProvisional: false,
        tech: null,
      });
      emit({
        type: "confirmed",
        trigger,
        applied: false,
        alreadyConfirmed: true,
        tech: null,
        message: null,
      });
      return result;
    }
    if (before.offer && before.offer.options.length === 0) {
      notice = { tone: "info", text: TECH_POOL_EMPTY_NOTICE };
    }
    lastResolution = Object.freeze({
      trigger,
      applied: false,
      usedProvisional: false,
      tech: null,
    });
    return result;
  };

  return {
    getConfig() {
      return config;
    },
    getState() {
      return state;
    },
    setState(next: SideTechState) {
      state = next;
    },
    getNotice() {
      return notice;
    },
    clearNotice() {
      notice = null;
    },
    setNotice(next: TechNotice | null) {
      notice = next;
    },
    getLastResolution() {
      return lastResolution;
    },
    openRound(round: number, stream: Xorshift32Stream): DrawTechOfferResult {
      const result = drawTechOffer(config, state, stream, round);
      if (!result.ok) {
        notice = { tone: "warning", text: failureText(result) };
        return result;
      }
      state = result.state;
      notice = null;
      lastResolution = null;
      emit({
        type: "offered",
        round,
        optionCount: result.offer.options.length,
      });
      return result;
    },
    select(optionId: string | null): ProvisionalTechResult {
      const result = setProvisionalTech(state, optionId);
      if (!result.ok) {
        if (result.code !== "ALREADY_CONFIRMED") {
          notice = { tone: "warning", text: failureText(result) };
        }
        return result;
      }
      state = result.state;
      emit({ type: "provisional", optionId: result.optionId });
      return result;
    },
    preview(optionId: string): TechPreviewResult {
      return previewTechChoice(config, state, optionId);
    },
    confirm(optionId?: string): TechAppliedResult {
      const before = state;
      const result = confirmTech(
        config,
        state,
        optionId,
        "confirm",
      );
      if (!result.ok) {
        notice = { tone: "warning", text: failureText(result) };
        return result;
      }
      state = result.state;
      if (result.applied && result.tech) {
        const message = confirmMessage("confirm", result.tech, false);
        notice = { tone: "success", text: message };
        lastResolution = Object.freeze({
          trigger: "confirm",
          applied: true,
          usedProvisional: before.provisionalOptionId === result.tech.techId,
          tech: result.tech,
        });
        emit({
          type: "confirmed",
          trigger: "confirm",
          applied: true,
          alreadyConfirmed: false,
          tech: result.tech,
          message,
        });
      } else if (result.alreadyConfirmed) {
        notice = { tone: "info", text: TECH_ALREADY_CONFIRMED_NOTICE };
        lastResolution = Object.freeze({
          trigger: "confirm",
          applied: false,
          usedProvisional: false,
          tech: null,
        });
        emit({
          type: "confirmed",
          trigger: "confirm",
          applied: false,
          alreadyConfirmed: true,
          tech: null,
          message: null,
        });
      }
      return result;
    },
    closePanel(): SideTechState {
      state = closeTechPanel(state);
      emit({ type: "closed" });
      return state;
    },
    reopenPanel(): SideTechState {
      state = { ...state, panelClosed: false };
      emit({ type: "reopened" });
      return state;
    },
    commitOnLock(): TechAppliedResult {
      const before = state;
      const result = commitTechOnLock(config, state);
      return applyResolution("lock", result, before);
    },
    resolveDeadline(): TechAppliedResult {
      const before = state;
      const result = resolveTechDeadline(config, state);
      return applyResolution("timeout", result, before);
    },
  };
}

export interface TechBannerView {
  readonly tone: "info" | "success" | "warning";
  readonly text: string;
}

export interface TechOfferModel {
  readonly round: number;
  readonly poolStatus: TechOffer["poolStatus"];
  readonly cards: readonly TechCardView[];
  readonly defaultOptionId: string | null;
  readonly confirmedOptionId: string | null;
  readonly provisionalOptionId: string | null;
  readonly confirmed: boolean;
  readonly banner: TechBannerView | null;
}

export function buildTechOfferModel(
  config: TechConfig,
  state: SideTechState,
  tables?: PrepTables,
  notice?: TechNotice | null,
): TechOfferModel {
  const offer = state.offer;
  const cards = buildTechOfferView(config, state, tables);
  let banner: TechBannerView | null = null;
  if (notice && notice.text.length > 0) {
    banner = { tone: notice.tone, text: notice.text };
  } else if (offer && offer.poolStatus === "empty") {
    banner = { tone: "info", text: TECH_POOL_EMPTY_NOTICE };
  } else if (offer && offer.poolStatus === "short") {
    banner = { tone: "warning", text: TECH_POOL_SHORT_NOTICE };
  }
  return Object.freeze({
    round: offer?.round ?? 0,
    poolStatus: offer?.poolStatus ?? "empty",
    cards,
    defaultOptionId: offer?.defaultOptionId ?? null,
    confirmedOptionId: state.confirmedOptionId,
    provisionalOptionId: state.provisionalOptionId,
    confirmed: state.confirmedOptionId !== null,
    banner,
  });
}

export interface TechDetailModel {
  readonly optionId: string;
  readonly name: string;
  readonly glyph: string;
  readonly direction: TechDirection;
  readonly directionLabel: string;
  readonly tier: number;
  readonly tierText: string;
  readonly directionTierText: string;
  readonly effectText: string;
  readonly targetLabel: string;
  readonly defaultNote: string | null;
  readonly tierChangeText: string;
  readonly deltaText: string;
  readonly rows: readonly TechDetailRow[];
  readonly state: TechCardState;
  readonly confirmed: boolean;
  readonly canConfirm: boolean;
  readonly confirmLabel: string;
  readonly hintText: string;
}

export interface TechDetailRow {
  readonly label: string;
  readonly value: string;
  readonly tone?: "normal" | "success" | "gold";
}

export function buildTechDetailModel(
  config: TechConfig,
  state: SideTechState,
  optionId: string,
  tables?: PrepTables,
): TechDetailModel | null {
  const offer = state.offer;
  if (!offer) return null;
  const option = offer.options.find((item) => item.optionId === optionId);
  if (!option) return null;
  const unitNames = buildTechUnitNameMap(tables);
  const card = buildTechCardView(config, state, option, unitNames);
  const confirmed = state.confirmedOptionId !== null;
  const isConfirmedOption = state.confirmedOptionId === option.optionId;
  const confirmedThis = confirmed && isConfirmedOption;
  const canConfirm = !confirmed;
  const rows: TechDetailRow[] = [
    { label: "方向 · 等级", value: card.directionTierText },
    { label: "档位变化", value: card.tierChangeText },
    {
      label: "差值",
      value: card.upgrade ? `较当前档 ${card.deltaText}` : `+${formatEffectValue(card.effectType, card.effectValue)}`,
    },
    { label: "叠加", value: "同类型加算；同名替换旧档" },
    { label: "时长", value: "本局" },
    { label: "生效", value: "确认后本轮（不追补已结算）" },
  ];
  if (card.isDefault) {
    rows.push({
      label: "默认项",
      value: "未选时自动采用",
      tone: "gold",
    });
  }
  const hintText = confirmedThis
    ? TECH_FOOTNOTE_CONFIRMED_CLOSE
    : confirmed
      ? TECH_ALREADY_CONFIRMED_NOTICE
      : TECH_DETAIL_CLOSE_HINT;
  return Object.freeze({
    optionId: card.optionId,
    name: card.name,
    glyph: card.glyph,
    direction: card.direction,
    directionLabel: card.directionLabel,
    tier: card.tier,
    tierText: card.tierText,
    directionTierText: card.directionTierText,
    effectText: card.effectText,
    targetLabel: card.targetLabel,
    defaultNote: null,
    tierChangeText: card.tierChangeText,
    deltaText: card.deltaText,
    rows: Object.freeze(rows),
    state: card.state,
    confirmed: confirmedThis,
    canConfirm,
    confirmLabel: confirmedThis ? TECH_CONFIRMED_LABEL : TECH_CONFIRM_LABEL,
    hintText,
  });
}

export interface TechCardVisual {
  readonly fill: string;
  readonly borderColor: string;
  readonly borderWidth: number;
  readonly nameColor: string;
  readonly metaColor: string;
  readonly effectColor: string;
  readonly targetColor: string;
  readonly dimmed: boolean;
  readonly stateBadge: {
    readonly text: string;
    readonly color: string;
  } | null;
}

export function resolveTechCardVisual(
  theme: UiTheme,
  card: TechCardView,
): TechCardVisual {
  const base = {
    nameColor: token(theme, "text/primary"),
    metaColor: token(theme, "text/secondary"),
    effectColor: token(theme, "action/primary"),
    targetColor: token(theme, "text/secondary"),
    dimmed: false,
    stateBadge: null as TechCardVisual["stateBadge"],
  };
  if (card.state === "provisional") {
    return Object.freeze({
      ...base,
      fill: token(theme, "bg/selected"),
      borderColor: token(theme, "action/primary"),
      borderWidth: theme.stroke.selected,
      stateBadge: {
        text: TECH_PROVISIONAL_BADGE,
        color: token(theme, "action/primary"),
      },
    });
  }
  if (card.state === "confirmed") {
    return Object.freeze({
      ...base,
      fill: token(theme, "bg/raised2"),
      borderColor: token(theme, "sem/success"),
      borderWidth: theme.stroke.selected,
      effectColor: token(theme, "sem/success"),
      stateBadge: {
        text: TECH_CONFIRMED_BADGE,
        color: token(theme, "sem/success"),
      },
    });
  }
  if (card.state === "disabled") {
    return Object.freeze({
      ...base,
      fill: token(theme, "bg/raised"),
      borderColor: token(theme, "line/soft"),
      borderWidth: theme.stroke.l2,
      nameColor: token(theme, "text/disabled"),
      metaColor: token(theme, "text/disabled"),
      effectColor: token(theme, "text/disabled"),
      targetColor: token(theme, "text/disabled"),
      dimmed: true,
      stateBadge: null,
    });
  }
  return Object.freeze({
    ...base,
    fill: token(theme, "bg/base"),
    borderColor: token(theme, "line/strong"),
    borderWidth: theme.stroke.l2,
  });
}

export function techDirectionColor(
  theme: UiTheme,
  direction: TechDirection,
): string {
  switch (direction) {
    case "military":
      return token(theme, "action/primary");
    case "agriculture":
      return token(theme, "sem/success");
    case "defense":
      return token(theme, "ally/blue");
    case "generic":
    default:
      return token(theme, "decor/gold");
  }
}

export function techCardDetailHitRect(cardRect: Rect): Rect {
  return Object.freeze({
    x: cardRect.x + cardRect.width - 88,
    y: cardRect.y + cardRect.height - 88,
    width: 88,
    height: 88,
  });
}

export function techCardDetailVisualRect(cardRect: Rect): Rect {
  return Object.freeze({
    x: cardRect.x + cardRect.width - 88 + 6,
    y: cardRect.y + cardRect.height - 40,
    width: 76,
    height: 32,
  });
}

export interface TechChoiceLayoutOptions {
  readonly safeTop?: number;
  readonly safeBottom?: number;
  readonly logicalHeight?: number;
  readonly phaseLabel?: string;
  readonly capsule?: LogicalCapsuleRect | null;
}

export interface TechChoiceLayout {
  readonly width: number;
  readonly height: number;
  readonly safeTop: number;
  readonly safeBottom: number;
  readonly largeText: boolean;
  readonly topBarRect: Rect;
  readonly chipRect: Rect;
  readonly chipText: string;
  readonly chipFontSize: number;
  readonly resourceText: string;
  readonly resourceX: number;
  readonly resourceFontSize: number;
  readonly timerRect: Rect;
  readonly timerText: string;
  readonly timerFontSize: number;
  readonly timerUrgent: boolean;
  readonly closeVisualRect: Rect;
  readonly closeHitRect: Rect;
  readonly contentRight: number;
  readonly panelRect: Rect;
  readonly innerX: number;
  readonly innerWidth: number;
  readonly titleX: number;
  readonly titleY: number;
  readonly titleSize: number;
  readonly headerHintText: string;
  readonly headerHintRect: Rect;
  readonly headerHintFontSize: number;
  readonly bannerRect: Rect | null;
  readonly bannerText: string;
  readonly bannerTone: "info" | "success" | "warning";
  readonly bannerFontSize: number;
  readonly cardsTop: number;
  readonly cardHeight: number;
  readonly cardRects: readonly Rect[];
  readonly confirmButton: Rect;
  readonly confirmLabel: string;
  readonly confirmDisabled: boolean;
  readonly footnoteLines: readonly TechFootnoteLine[];
}

export interface TechFootnoteLine {
  readonly text: string;
  readonly y: number;
  readonly size: number;
  readonly colorKey: "text/secondary" | "text/disabled";
  readonly weight: "normal" | "bold";
}

function pointInRect(rect: Rect, x: number, y: number): boolean {
  return (
    x >= rect.x &&
    x <= rect.x + rect.width &&
    y >= rect.y &&
    y <= rect.y + rect.height
  );
}

function pad2(value: number): string {
  return String(Math.max(0, Math.floor(value))).padStart(2, "0");
}

export function computeTechChoiceLayout(
  theme: UiTheme,
  model: TechOfferModel,
  input: {
    readonly round: number;
    readonly roundsTotal: number;
    readonly phaseLabel?: string;
    readonly gold: number;
    readonly foodUsed: number;
    readonly foodCap: number;
    readonly remainingSeconds: number;
    readonly options?: TechChoiceLayoutOptions;
  },
): TechChoiceLayout {
  const safeTop = Math.max(0, input.options?.safeTop ?? 0);
  const safeBottom = Math.max(0, input.options?.safeBottom ?? 0);
  const logicalHeight = input.options?.logicalHeight ?? LOGICAL_HEIGHT;
  const largeText = theme.preferences.largeText;
  const contentRight = getCapsuleAwareContentRight(
    input.options?.capsule,
    safeTop,
    safeTop + TECH_CHOICE_TOP_BAR_HEIGHT,
    theme.touch.capsuleAvoid,
  );
  const topBarRect: Rect = Object.freeze({
    x: 0,
    y: safeTop,
    width: LOGICAL_WIDTH,
    height: TECH_CHOICE_TOP_BAR_HEIGHT,
  });
  const closeVisualRect: Rect = Object.freeze({
    x: contentRight - TECH_CLOSE_VISUAL_SIZE,
    y: safeTop + (TECH_CHOICE_TOP_BAR_HEIGHT - TECH_CLOSE_VISUAL_SIZE) / 2,
    width: TECH_CLOSE_VISUAL_SIZE,
    height: TECH_CLOSE_VISUAL_SIZE,
  });
  const closeHitRect: Rect = Object.freeze({
    x: contentRight - 88,
    y: safeTop,
    width: 88,
    height: 88,
  });
  const timerFontSize = largeText
    ? theme.typography.h2
    : theme.typography.h3;
  const timerWidth = Math.max(
    timerFontSize * 1.7,
    estimateTextWidth("00s", timerFontSize) + 16,
  );
  const timerRect: Rect = Object.freeze({
    x: closeHitRect.x - 8 - timerWidth,
    y: safeTop + (TECH_CHOICE_TOP_BAR_HEIGHT - 56) / 2,
    width: timerWidth,
    height: 56,
  });

  const phaseLabel = input.phaseLabel ?? "科技";
  const chipText = `第 ${input.round}/${input.roundsTotal} 回合 · ${phaseLabel}`;
  const resourceText = `金 ${input.gold} · 粮 ${input.foodUsed}/${input.foodCap}`;
  let resourceFontSize = theme.typography.caption;
  let chipFontSize = theme.typography.caption;
  const availableLeft = timerRect.x - 8 - 8;
  const measureHeader = (): number =>
    estimateTextWidth(chipText, chipFontSize) +
    24 +
    10 +
    estimateTextWidth(resourceText, resourceFontSize);
  while (chipFontSize > 14 && measureHeader() > availableLeft) {
    chipFontSize -= 1;
    resourceFontSize = Math.max(14, resourceFontSize - 1);
  }
  const chipHeight = 44;
  const chipWidth = Math.min(
    availableLeft,
    estimateTextWidth(chipText, chipFontSize) + 24,
  );
  const chipRect: Rect = Object.freeze({
    x: 8,
    y: safeTop + (TECH_CHOICE_TOP_BAR_HEIGHT - chipHeight) / 2,
    width: chipWidth,
    height: chipHeight,
  });
  const resourceX = chipRect.x + chipRect.width + 10;

  const seconds = Math.max(0, input.remainingSeconds);
  const timerText = `${pad2(seconds)}s`;
  const timerUrgent = seconds <= 5;

  const pad = TECH_PANEL_PADDING;
  const innerX = TECH_PANEL_X + pad;
  const innerWidth = TECH_PANEL_WIDTH - pad * 2;
  const headerHeight = 48;
  const bannerText = model.banner?.text ?? "";
  const bannerTone = model.banner?.tone ?? "info";
  const hasBanner = bannerText.length > 0;
  const bannerHeight = hasBanner ? TECH_BANNER_HEIGHT : 0;
  const bannerGap = hasBanner ? 10 : 0;
  const cardHeight = largeText
    ? TECH_CARD_HEIGHT_LARGE_TEXT
    : TECH_CARD_HEIGHT;
  const footnoteSize = theme.typography.micro;
  const footnoteLineHeight = Math.round(footnoteSize * 1.35);
  const footnote1: TechFootnoteLine = Object.freeze({
    text: model.confirmed ? TECH_FOOTNOTE_CONFIRMED : TECH_FOOTNOTE_CONFIRM,
    y: 0,
    size: footnoteSize,
    colorKey: model.confirmed ? "text/secondary" : "text/secondary",
    weight: "bold",
  });
  const footnote2: TechFootnoteLine = Object.freeze({
    text: model.confirmed
      ? TECH_FOOTNOTE_CONFIRMED_CLOSE
      : TECH_FOOTNOTE_CLOSE,
    y: 0,
    size: footnoteSize,
    colorKey: "text/disabled",
    weight: "normal",
  });

  const panelHeight =
    pad +
    headerHeight +
    12 +
    bannerHeight +
    bannerGap +
    cardHeight +
    16 +
    TECH_CONFIRM_HEIGHT +
    10 +
    footnoteLineHeight * 2 +
    pad;
  const contentTop = topBarRect.y + topBarRect.height;
  const contentBottom = logicalHeight - safeBottom;
  const panelY =
    contentTop + Math.max(0, Math.round((contentBottom - contentTop - panelHeight) / 2));
  const panelRect: Rect = Object.freeze({
    x: TECH_PANEL_X,
    y: panelY,
    width: TECH_PANEL_WIDTH,
    height: panelHeight,
  });

  let cursor = panelRect.y + pad;
  const titleY = cursor + headerHeight / 2;
  const titleSize = largeText ? theme.typography.h2 : theme.typography.h3;
  const headerHintText = model.confirmed
    ? TECH_CONFIRMED_HINT
    : TECH_DEFAULT_HINT;
  let headerHintFontSize = theme.typography.micro;
  const titleWidth = estimateTextWidth(TECH_CHOICE_TITLE, titleSize);
  const hintMaxWidth = innerWidth - titleWidth - 12;
  while (
    headerHintFontSize > 14 &&
    estimateTextWidth(headerHintText, headerHintFontSize) + 20 > hintMaxWidth
  ) {
    headerHintFontSize -= 1;
  }
  const headerHintWidth = Math.min(
    hintMaxWidth,
    estimateTextWidth(headerHintText, headerHintFontSize) + 20,
  );
  const headerHintRect: Rect = Object.freeze({
    x: innerX + innerWidth - headerHintWidth,
    y: cursor + (headerHeight - 36) / 2,
    width: headerHintWidth,
    height: 36,
  });
  cursor += headerHeight + 12;

  let bannerRect: Rect | null = null;
  let bannerFontSize = theme.typography.caption;
  if (hasBanner) {
    while (
      bannerFontSize > 16 &&
      estimateTextWidth(bannerText, bannerFontSize) + 24 > innerWidth
    ) {
      bannerFontSize -= 1;
    }
    bannerRect = Object.freeze({
      x: innerX,
      y: cursor,
      width: innerWidth,
      height: bannerHeight,
    });
    cursor += bannerHeight + bannerGap;
  }

  const cardsTop = cursor;
  const count = model.cards.length;
  const cardRects: Rect[] = [];
  if (count > 0) {
    const rowWidth =
      count * TECH_CARD_WIDTH + (count - 1) * TECH_CARD_GAP;
    const startX = Math.round((LOGICAL_WIDTH - rowWidth) / 2);
    for (let index = 0; index < count; index += 1) {
      cardRects.push(
        Object.freeze({
          x: startX + index * (TECH_CARD_WIDTH + TECH_CARD_GAP),
          y: cardsTop,
          width: TECH_CARD_WIDTH,
          height: cardHeight,
        }),
      );
    }
  }
  cursor += cardHeight + 16;

  const confirmButton: Rect = Object.freeze({
    x: innerX,
    y: cursor,
    width: innerWidth,
    height: TECH_CONFIRM_HEIGHT,
  });
  cursor += TECH_CONFIRM_HEIGHT + 10;

  const footnote1Placed = Object.freeze({ ...footnote1, y: cursor });
  cursor += footnoteLineHeight;
  const footnote2Placed = Object.freeze({ ...footnote2, y: cursor });

  const confirmDisabled = model.confirmed || model.cards.length === 0;
  const confirmLabel = model.confirmed
    ? TECH_CONFIRMED_LABEL
    : TECH_CONFIRM_LABEL;

  return Object.freeze({
    width: LOGICAL_WIDTH,
    height: logicalHeight,
    safeTop,
    safeBottom,
    largeText,
    topBarRect,
    chipRect,
    chipText,
    chipFontSize,
    resourceText,
    resourceX,
    resourceFontSize,
    timerRect,
    timerText,
    timerFontSize,
    timerUrgent,
    closeVisualRect,
    closeHitRect,
    contentRight,
    panelRect,
    innerX,
    innerWidth,
    titleX: innerX,
    titleY,
    titleSize,
    headerHintText,
    headerHintRect,
    headerHintFontSize,
    bannerRect,
    bannerText,
    bannerTone,
    bannerFontSize,
    cardsTop,
    cardHeight,
    cardRects: Object.freeze(cardRects),
    confirmButton,
    confirmLabel,
    confirmDisabled,
    footnoteLines: Object.freeze([footnote1Placed, footnote2Placed]),
  });
}

export interface TechDetailLayoutOptions {
  readonly safeTop?: number;
  readonly safeBottom?: number;
  readonly logicalHeight?: number;
  readonly topBarBottom?: number;
}

export interface TechDetailRowLayout {
  readonly row: TechDetailRow;
  readonly y: number;
  readonly labelX: number;
  readonly valueX: number;
  readonly size: number;
  readonly valueSize: number;
}

export interface TechDetailLayout {
  readonly overlayId: typeof TECH_DETAIL_OVERLAY_ID;
  readonly maskRect: Rect;
  readonly cardRect: Rect;
  readonly innerX: number;
  readonly innerWidth: number;
  readonly titleX: number;
  readonly titleY: number;
  readonly titleSize: number;
  readonly directionTierText: string;
  readonly directionTierY: number;
  readonly directionTierSize: number;
  readonly effectText: string;
  readonly effectX: number;
  readonly effectY: number;
  readonly effectSize: number;
  readonly targetChipRect: Rect;
  readonly targetChipText: string;
  readonly targetChipFontSize: number;
  readonly dividerY: number;
  readonly rows: readonly TechDetailRowLayout[];
  readonly noteText: string | null;
  readonly noteY: number;
  readonly hintY: number;
  readonly hintText: string;
  readonly hintSize: number;
  readonly closeVisualRect: Rect;
  readonly closeHitRect: Rect;
  readonly confirmButton: Rect;
  readonly confirmLabel: string;
  readonly confirmDisabled: boolean;
}

export function computeTechDetailLayout(
  theme: UiTheme,
  model: TechDetailModel,
  input: {
    readonly safeTop?: number;
    readonly safeBottom?: number;
    readonly logicalHeight?: number;
    readonly topBarBottom?: number;
  } = {},
): TechDetailLayout {
  const safeTop = Math.max(0, input.safeTop ?? 0);
  const safeBottom = Math.max(0, input.safeBottom ?? 0);
  const logicalHeight = input.logicalHeight ?? LOGICAL_HEIGHT;
  const topBarBottom =
    input.topBarBottom ?? safeTop + TECH_CHOICE_TOP_BAR_HEIGHT;
  const pad = TECH_DETAIL_PADDING;
  const cardWidth = Math.min(TECH_DETAIL_WIDTH, LOGICAL_WIDTH - 40);
  const innerWidth = cardWidth - pad * 2;
  const headerHeight = 52;
  const effectRowHeight = 56;
  const rowHeight = TECH_DETAIL_ROW_HEIGHT;
  const noteHeight = model.defaultNote ? 36 : 0;
  const hintSize = Math.max(16, theme.typography.micro - 4);
  const hintHeight = 30;

  const cardHeight =
    pad +
    headerHeight +
    8 +
    effectRowHeight +
    8 +
    1 +
    8 +
    model.rows.length * rowHeight +
    noteHeight +
    8 +
    hintHeight +
    10 +
    TECH_CONFIRM_HEIGHT +
    pad;
  const availableTop = topBarBottom + 8;
  const contentBottom = logicalHeight - safeBottom;
  const cardY = Math.max(
    availableTop,
    Math.round(availableTop + (contentBottom - availableTop - cardHeight) / 2),
  );
  const cardRect: Rect = Object.freeze({
    x: Math.round((LOGICAL_WIDTH - cardWidth) / 2),
    y: cardY,
    width: cardWidth,
    height: cardHeight,
  });
  const innerX = cardRect.x + pad;

  let cursor = cardRect.y + pad;
  const titleY = cursor + headerHeight / 2;
  const titleX = innerX;
  const titleSize = theme.typography.h3;
  cursor += headerHeight + 8;

  const closeVisualRect: Rect = Object.freeze({
    x: cardRect.x + cardRect.width - pad - TECH_DETAIL_CLOSE_VISUAL_SIZE,
    y: cardRect.y + pad + (headerHeight - TECH_DETAIL_CLOSE_VISUAL_SIZE) / 2,
    width: TECH_DETAIL_CLOSE_VISUAL_SIZE,
    height: TECH_DETAIL_CLOSE_VISUAL_SIZE,
  });
  const closeHitRect: Rect = Object.freeze({
    x: Math.min(
      closeVisualRect.x + TECH_DETAIL_CLOSE_VISUAL_SIZE / 2 - 44,
      cardRect.x + cardRect.width - 88,
    ),
    y: Math.max(
      cardRect.y,
      closeVisualRect.y + TECH_DETAIL_CLOSE_VISUAL_SIZE / 2 - 44,
    ),
    width: 88,
    height: 88,
  });

  const directionTierY = cursor + 16;
  const directionTierSize = theme.typography.caption;
  cursor += 32;

  const effectSize = Math.min(
    theme.typography.body,
    Math.max(24, theme.typography.body - 2),
  );
  const effectText = model.effectText;
  let targetChipFontSize = theme.typography.micro;
  let targetChipText = model.targetLabel;
  let targetChipWidth =
    estimateTextWidth(targetChipText, targetChipFontSize) + 24;
  const maxChipWidth = innerWidth - 16;
  let effectFontSize = effectSize;
  while (
    effectFontSize > 20 &&
    estimateTextWidth(effectText, effectFontSize) +
      16 +
      Math.min(targetChipWidth, maxChipWidth) >
      innerWidth
  ) {
    effectFontSize -= 1;
  }
  if (targetChipWidth > maxChipWidth) {
    targetChipWidth = maxChipWidth;
  }
  const effectY = cursor + 20;
  const targetChipRect: Rect = Object.freeze({
    x: innerX + innerWidth - targetChipWidth,
    y: effectY - 18,
    width: targetChipWidth,
    height: 36,
  });
  cursor += effectRowHeight + 8;
  const dividerY = cursor;
  cursor += 1 + 8;

  const rows: TechDetailRowLayout[] = [];
  const valueSize = theme.typography.caption;
  const labelSize = theme.typography.micro;
  for (const row of model.rows) {
    rows.push(
      Object.freeze({
        row,
        y: cursor + rowHeight / 2,
        labelX: innerX,
        valueX: innerX + innerWidth,
        size: labelSize,
        valueSize,
      }),
    );
    cursor += rowHeight;
  }

  let noteY = cursor;
  if (model.defaultNote) {
    noteY = cursor + 18;
    cursor += noteHeight;
  }
  cursor += 8;
  const hintY = cursor + hintHeight / 2;
  cursor += hintHeight + 10;
  const confirmButton: Rect = Object.freeze({
    x: innerX,
    y: cursor,
    width: innerWidth,
    height: TECH_CONFIRM_HEIGHT,
  });

  return Object.freeze({
    overlayId: TECH_DETAIL_OVERLAY_ID,
    maskRect: Object.freeze({
      x: 0,
      y: topBarBottom,
      width: LOGICAL_WIDTH,
      height: logicalHeight - topBarBottom,
    }),
    cardRect,
    innerX,
    innerWidth,
    titleX,
    titleY,
    titleSize,
    directionTierText: model.directionTierText,
    directionTierY,
    directionTierSize,
    effectText,
    effectX: innerX,
    effectY,
    effectSize: effectFontSize,
    targetChipRect,
    targetChipText,
    targetChipFontSize,
    dividerY,
    rows: Object.freeze(rows),
    noteText: model.defaultNote,
    noteY,
    hintY,
    hintText: model.hintText,
    hintSize,
    closeVisualRect,
    closeHitRect,
    confirmButton,
    confirmLabel: model.confirmLabel,
    confirmDisabled: !model.canConfirm,
  });
}

export type TechChoiceHit =
  | { readonly type: "close" }
  | { readonly type: "confirm" }
  | { readonly type: "card"; readonly optionId: string }
  | { readonly type: "card-detail"; readonly optionId: string }
  | { readonly type: "panel" };

export function hitTestTechChoice(
  layout: TechChoiceLayout,
  cards: readonly TechCardView[],
  x: number,
  y: number,
): TechChoiceHit | null {
  if (pointInRect(layout.closeHitRect, x, y)) {
    return { type: "close" };
  }
  const confirmSpec = {
    id: "tech-confirm",
    rect: layout.confirmButton,
    label: layout.confirmLabel,
    variant: "primary" as const,
    state: layout.confirmDisabled ? ("disabled" as const) : ("normal" as const),
  };
  if (!layout.confirmDisabled && hitTestButton(confirmSpec, x, y)) {
    return { type: "confirm" };
  }
  for (let index = 0; index < layout.cardRects.length; index += 1) {
    const rect = layout.cardRects[index];
    const card = cards[index];
    if (!card) continue;
    if (pointInRect(techCardDetailHitRect(rect), x, y)) {
      return { type: "card-detail", optionId: card.optionId };
    }
    if (pointInRect(rect, x, y)) {
      return { type: "card", optionId: card.optionId };
    }
  }
  if (pointInRect(layout.panelRect, x, y)) {
    return { type: "panel" };
  }
  return null;
}

export type TechDetailHit =
  | { readonly type: "close" }
  | { readonly type: "backdrop" }
  | { readonly type: "confirm" }
  | { readonly type: "inside" }
  | null;

export function hitTestTechDetail(
  layout: TechDetailLayout,
  x: number,
  y: number,
): TechDetailHit {
  if (pointInRect(layout.closeHitRect, x, y)) {
    return { type: "close" };
  }
  const confirmSpec = {
    id: "tech-detail-confirm",
    rect: layout.confirmButton,
    label: layout.confirmLabel,
    variant: "primary" as const,
    state: layout.confirmDisabled ? ("disabled" as const) : ("normal" as const),
  };
  if (!layout.confirmDisabled && hitTestButton(confirmSpec, x, y)) {
    return { type: "confirm" };
  }
  if (pointInRect(layout.cardRect, x, y)) {
    return { type: "inside" };
  }
  return { type: "backdrop" };
}

function drawBadge(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  x: number,
  y: number,
  text: string,
  color: string,
  fill: string,
): void {
  const size = Math.max(16, theme.typography.micro - 4);
  const width = Math.ceil(estimateTextWidth(text, size)) + 16;
  const height = 28;
  fillRoundedRect(context, x, y, width, height, height / 2, fill);
  strokeRoundedRect(context, x, y, width, height, height / 2, color, 1);
  drawText(context, text, x + width / 2, y + height / 2, {
    size,
    color,
    weight: "bold",
    align: "center",
    baseline: "middle",
  });
}

function drawTechTopBar(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: TechChoiceLayout,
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
  context.fillRect(
    bar.x,
    bar.y + bar.height - theme.stroke.l2,
    bar.width,
    theme.stroke.l2,
  );
  context.restore();

  const chip = layout.chipRect;
  const chipSkinned = drawUiNineSlice(
    context,
    "chip_tab_badge",
    "chip_default",
    chip,
    { slice: [16, 12, 16, 12] },
  );
  if (!chipSkinned) {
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
  }
  drawText(
    context,
    layout.chipText,
    chip.x + chip.width / 2,
    chip.y + chip.height / 2,
    {
      size: layout.chipFontSize,
      color: chipSkinned ? "#F1ECFA" : token(theme, "text/secondary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
    },
  );
  drawText(
    context,
    layout.resourceText,
    layout.resourceX,
    bar.y + bar.height / 2,
    {
      size: layout.resourceFontSize,
      color: token(theme, "text/primary"),
      weight: "bold",
      align: "left",
      baseline: "middle",
    },
  );
  drawText(
    context,
    layout.timerText,
    layout.timerRect.x + layout.timerRect.width - 4,
    layout.timerRect.y + layout.timerRect.height / 2,
    {
      size: layout.timerFontSize,
      color: layout.timerUrgent
        ? token(theme, "sem/warning")
        : token(theme, "text/primary"),
      weight: "bold",
      align: "right",
      baseline: "middle",
    },
  );
  const close = layout.closeVisualRect;
  fillRoundedRect(
    context,
    close.x,
    close.y,
    close.width,
    close.height,
    theme.radius.panel,
    token(theme, "bg/raised2"),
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
    "×",
    close.x + close.width / 2,
    close.y + close.height / 2,
    {
      size: theme.typography.body,
      color: token(theme, "text/primary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
    },
  );
}

function drawTechCard(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  rect: Rect,
  card: TechCardView,
): void {
  const visual = resolveTechCardVisual(theme, card);
  const assetVariant =
    card.state === "confirmed"
      ? card.currentTier >= 3
        ? "maxed"
        : "confirmed"
      : card.state === "disabled"
        ? "insufficient"
        : card.state === "provisional"
          ? "selected"
          : card.isDefault
            ? "default"
            : "normal";
  const skinned = drawUiSprite(context, "tech_card", assetVariant, rect);
  if (!skinned) {
    fillRoundedRect(
      context,
      rect.x,
      rect.y,
      rect.width,
      rect.height,
      theme.radius.panel,
      visual.fill,
    );
    strokeRoundedRect(
      context,
      rect.x,
      rect.y,
      rect.width,
      rect.height,
      theme.radius.panel,
      visual.borderColor,
      visual.borderWidth,
    );
  }
  const techIcon = techIconKeyFor(card.familyId || card.techId);
  if (techIcon) {
    drawUiIcon(
      context,
      "ico_tech",
      techIcon,
      rect.x + rect.width / 2,
      rect.y + (theme.preferences.largeText ? 30 : 28),
      Math.min(36, rect.width * 0.22),
    );
  }
  const large = theme.preferences.largeText;
  if (card.isDefault) {
    drawBadge(
      context,
      theme,
      rect.x + 8,
      rect.y + 8,
      TECH_DEFAULT_BADGE,
      token(theme, "decor/gold"),
      token(theme, "bg/raised"),
    );
  }
  if (visual.stateBadge) {
    const badgeFont = Math.max(16, theme.typography.micro - 4);
    const badgeWidth =
      Math.ceil(estimateTextWidth(visual.stateBadge.text, badgeFont)) + 16;
    const badgeFill =
      card.state === "confirmed"
        ? token(theme, "bg/raised2")
        : token(theme, "bg/selected");
    drawBadge(
      context,
      theme,
      rect.x + rect.width - 8 - badgeWidth,
      rect.y + 8,
      visual.stateBadge.text,
      visual.stateBadge.color,
      badgeFill,
    );
  }

  const centerX = rect.x + rect.width / 2;
  const nameY = rect.y + (large ? 74 : 62);
  drawText(context, card.name, centerX, nameY, {
    size: theme.typography.h3,
    color: visual.nameColor,
    weight: "bold",
    align: "center",
    baseline: "middle",
    family: "display",
  });
  const dirY = rect.y + (large ? 108 : 92);
  drawText(context, card.directionTierText, centerX, dirY, {
    size: theme.typography.caption,
    color: techDirectionColor(theme, card.direction),
    weight: "bold",
    align: "center",
    baseline: "middle",
  });

  const effectSize = Math.round(
    theme.typography.body - (large ? 2 : 4),
  );
  const effectLines = wrapTextLines(
    card.effectText,
    effectSize,
    rect.width - 24,
    2,
  );
  const effectTop = rect.y + (large ? 122 : 112);
  const lineHeight = Math.round(effectSize * 1.25);
  for (let index = 0; index < effectLines.length; index += 1) {
    drawText(
      context,
      effectLines[index],
      centerX,
      effectTop + index * lineHeight + lineHeight / 2,
      {
        size: effectSize,
        color: visual.effectColor,
        weight: "bold",
        align: "center",
        baseline: "middle",
      },
    );
  }

  const pill = techCardDetailVisualRect(rect);
  drawText(
    context,
    card.targetText,
    centerX,
    pill.y - 22,
    {
      size: Math.max(16, theme.typography.micro - 2),
      color: visual.targetColor,
      align: "center",
      baseline: "middle",
    },
  );

  fillRoundedRect(
    context,
    pill.x,
    pill.y,
    pill.width,
    pill.height,
    theme.radius.panel,
    token(theme, "bg/raised"),
  );
  strokeRoundedRect(
    context,
    pill.x,
    pill.y,
    pill.width,
    pill.height,
    theme.radius.panel,
    token(theme, "line/strong"),
    theme.stroke.l1,
  );
  drawText(
    context,
    TECH_DETAIL_LABEL,
    pill.x + pill.width / 2,
    pill.y + pill.height / 2,
    {
      size: Math.max(16, theme.typography.micro - 4),
      color: token(theme, "text/secondary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
    },
  );
  if (card.state !== "disabled" && card.state !== "confirmed") {
    drawPressTint(context, theme, rect, theme.radius.panel);
  }
}

function bannerToneColor(theme: UiTheme, tone: TechBannerView["tone"]): string {
  if (tone === "success") return token(theme, "sem/success");
  if (tone === "warning") return token(theme, "sem/warning");
  return token(theme, "text/secondary");
}

export interface TechCardMotion {
  readonly optionId: string;
  readonly phase: "select" | "confirm";
  readonly progress: number;
}

export function drawTechChoicePanel(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: TechChoiceLayout,
  model: TechOfferModel,
  cardMotion?: TechCardMotion,
): void {
  const panel = layout.panelRect;
  const panelSkinned = drawUiNineSlice(
    context,
    "panel_dialog",
    "detail_sheet_9slice",
    panel,
  );
  if (!panelSkinned) {
    fillRoundedRect(
      context,
      panel.x,
      panel.y,
      panel.width,
      panel.height,
      theme.radius.overlay,
      token(theme, "bg/raised"),
    );
    strokeRoundedRect(
      context,
      panel.x,
      panel.y,
      panel.width,
      panel.height,
      theme.radius.overlay,
      token(theme, "line/strong"),
      theme.stroke.l2,
    );
  }
  fillRoundedRect(
    context,
    panel.x + 2,
    panel.y + 2,
    panel.width - 4,
    1,
    0,
    token(theme, "bg/base"),
  );

  drawText(context, TECH_CHOICE_TITLE, layout.titleX, layout.titleY, {
    size: layout.titleSize,
    color: token(theme, "text/primary"),
    weight: "bold",
    align: "left",
    baseline: "middle",
    family: "display",
  });

  const hint = layout.headerHintRect;
  fillRoundedRect(
    context,
    hint.x,
    hint.y,
    hint.width,
    hint.height,
    hint.height / 2,
    token(theme, "bg/raised2"),
  );
  strokeRoundedRect(
    context,
    hint.x,
    hint.y,
    hint.width,
    hint.height,
    hint.height / 2,
    model.confirmed
      ? token(theme, "sem/success")
      : token(theme, "line/strong"),
    theme.stroke.l1,
  );
  drawText(
    context,
    layout.headerHintText,
    hint.x + hint.width / 2,
    hint.y + hint.height / 2,
    {
      size: layout.headerHintFontSize,
      color: model.confirmed
        ? token(theme, "sem/success")
        : token(theme, "text/secondary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
    },
  );

  if (layout.bannerRect) {
    const banner = layout.bannerRect;
    const color = bannerToneColor(theme, layout.bannerTone);
    fillRoundedRect(
      context,
      banner.x,
      banner.y,
      banner.width,
      banner.height,
      theme.radius.panel,
      token(theme, "bg/base"),
    );
    strokeRoundedRect(
      context,
      banner.x,
      banner.y,
      banner.width,
      banner.height,
      theme.radius.panel,
      color,
      theme.stroke.l1,
    );
    drawText(
      context,
      layout.bannerText,
      banner.x + banner.width / 2,
      banner.y + banner.height / 2,
      {
        size: layout.bannerFontSize,
        color,
        weight: "bold",
        align: "center",
        baseline: "middle",
      },
    );
  }

  for (let index = 0; index < model.cards.length; index += 1) {
    const rect = layout.cardRects[index];
    const card = model.cards[index];
    if (!rect || !card) continue;
    const motion =
      cardMotion && cardMotion.optionId === card.optionId
        ? cardMotion
        : undefined;
    if (motion && motion.progress < 1) {
      const eased = easeOutCubic(motion.progress);
      const scale =
        motion.phase === "select"
          ? 0.94 + 0.06 * eased
          : 1 + 0.035 * Math.sin(Math.PI * motion.progress);
      const canScale =
        typeof context.translate === "function" &&
        typeof context.scale === "function";
      if (canScale && Math.abs(scale - 1) > 0.0005) {
        const centerX = rect.x + rect.width / 2;
        const centerY = rect.y + rect.height / 2;
        context.save();
        context.translate?.(centerX, centerY);
        context.scale?.(scale, scale);
        context.translate?.(-centerX, -centerY);
        drawTechCard(context, theme, rect, card);
        context.restore();
      } else {
        drawTechCard(context, theme, rect, card);
      }
      if (motion.phase === "confirm") {
        context.save();
        context.globalAlpha =
          context.globalAlpha * 0.55 * (1 - motion.progress);
        strokeRoundedRect(
          context,
          rect.x - 4,
          rect.y - 4,
          rect.width + 8,
          rect.height + 8,
          theme.radius.panel + 2,
          token(theme, "action/primary"),
          Math.max(3, theme.stroke.selected),
        );
        context.restore();
      }
      continue;
    }
    drawTechCard(context, theme, rect, card);
  }
  if (model.cards.length === 0) {
    drawDashedRect(
      context,
      layout.innerX,
      layout.cardsTop,
      layout.innerWidth,
      layout.cardHeight,
      token(theme, "line/soft"),
      theme.stroke.l2,
      10,
      6,
    );
    drawText(
      context,
      "本回合无可用科技",
      layout.innerX + layout.innerWidth / 2,
      layout.cardsTop + layout.cardHeight / 2,
      {
        size: theme.typography.body,
        color: token(theme, "text/secondary"),
        weight: "bold",
        align: "center",
        baseline: "middle",
      },
    );
  }

  drawButton(context, theme, {
    id: "tech-confirm",
    rect: layout.confirmButton,
    label: layout.confirmLabel,
    variant: "primary",
    state: layout.confirmDisabled ? "disabled" : "normal",
  });

  for (const line of layout.footnoteLines) {
    drawText(
      context,
      line.text,
      layout.innerX + layout.innerWidth / 2,
      line.y + line.size / 2,
      {
        size: line.size,
        color: token(theme, line.colorKey),
        weight: line.weight,
        align: "center",
        baseline: "middle",
      },
    );
  }
}

export function drawTechDetail(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: TechDetailLayout,
  model: TechDetailModel,
): void {
  context.save();
  context.globalAlpha = OVERLAY_MASK_ALPHA;
  context.fillStyle = token(theme, "bg/overlay");
  context.fillRect(
    layout.maskRect.x,
    layout.maskRect.y,
    layout.maskRect.width,
    layout.maskRect.height,
  );
  context.restore();

  const card = layout.cardRect;
  const cardSkinned = drawUiNineSlice(
    context,
    "comp_detail_card",
    "tech",
    card,
    { inset: { left: 24, top: 24, right: 24, bottom: 24 } },
  );
  if (!cardSkinned) {
    fillRoundedRect(
      context,
      card.x,
      card.y,
      card.width,
      card.height,
      theme.radius.overlay,
      token(theme, "bg/base"),
    );
    strokeRoundedRect(
      context,
      card.x,
      card.y,
      card.width,
      card.height,
      theme.radius.overlay,
      token(theme, "line/strong"),
      theme.stroke.l2,
    );
  }
  const detailIcon = techIconKeyFor(model.optionId);
  if (detailIcon) {
    drawUiIcon(
      context,
      "ico_tech",
      detailIcon,
      layout.titleX - 24,
      layout.titleY,
      34,
    );
  }

  drawText(context, model.name, layout.titleX, layout.titleY, {
    size: layout.titleSize,
    color: token(theme, "text/primary"),
    weight: "bold",
    align: "left",
    baseline: "middle",
    family: "display",
  });
  drawText(
    context,
    TECH_DETAIL_TITLE,
    layout.titleX + estimateTextWidth(model.name, layout.titleSize) + 10,
    layout.titleY + 4,
    {
      size: theme.typography.micro,
      color: token(theme, "text/disabled"),
      align: "left",
      baseline: "middle",
    },
  );

  const close = layout.closeVisualRect;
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
  drawPressTint(context, theme, close, theme.radius.panel);
  drawText(
    context,
    "×",
    close.x + close.width / 2,
    close.y + close.height / 2,
    {
      size: theme.typography.body,
      color: token(theme, "text/primary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
    },
  );

  drawText(context, layout.directionTierText, layout.innerX, layout.directionTierY, {
    size: layout.directionTierSize,
    color: techDirectionColor(theme, model.direction),
    weight: "bold",
    align: "left",
    baseline: "middle",
  });

  drawText(context, layout.effectText, layout.effectX, layout.effectY, {
    size: layout.effectSize,
    color: token(theme, "action/primary"),
    weight: "bold",
    align: "left",
    baseline: "middle",
  });
  const chip = layout.targetChipRect;
  fillRoundedRect(
    context,
    chip.x,
    chip.y,
    chip.width,
    chip.height,
    chip.height / 2,
    token(theme, "bg/raised"),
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
    layout.targetChipText,
    chip.x + chip.width / 2,
    chip.y + chip.height / 2,
    {
      size: layout.targetChipFontSize,
      color: token(theme, "text/primary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
    },
  );

  context.save();
  context.fillStyle = token(theme, "line/strong");
  context.fillRect(layout.innerX, layout.dividerY, layout.innerWidth, 1);
  context.restore();

  for (const row of layout.rows) {
    drawText(context, row.row.label, row.labelX, row.y, {
      size: row.size,
      color: token(theme, "text/secondary"),
      align: "left",
      baseline: "middle",
    });
    const valueColor =
      row.row.tone === "gold"
        ? token(theme, "decor/gold")
        : token(theme, "text/primary");
    let valueSize = row.valueSize;
    while (
      valueSize > 16 &&
      estimateTextWidth(row.row.value, valueSize) > layout.innerWidth * 0.68
    ) {
      valueSize -= 1;
    }
    drawText(context, row.row.value, row.valueX, row.y, {
      size: valueSize,
      color: valueColor,
      weight: "bold",
      align: "right",
      baseline: "middle",
    });
  }

  if (layout.noteText) {
    drawText(context, layout.noteText, layout.innerX, layout.noteY, {
      size: theme.typography.micro,
      color: token(theme, "decor/gold"),
      weight: "bold",
      align: "left",
      baseline: "middle",
    });
  }

  drawText(
    context,
    layout.hintText,
    layout.innerX + layout.innerWidth / 2,
    layout.hintY,
    {
      size: layout.hintSize,
      color: token(theme, "text/disabled"),
      align: "center",
      baseline: "middle",
    },
  );

  drawButton(context, theme, {
    id: "tech-detail-confirm",
    rect: layout.confirmButton,
    label: layout.confirmLabel,
    variant: "primary",
    state: layout.confirmDisabled ? "disabled" : "normal",
  });
}

function renderPrepBackdrop(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  scene: PrepSceneModel,
  safeTop: number,
  safeBottom: number,
  logicalHeight: number = LOGICAL_HEIGHT,
  camera?: PrepMapCamera | null,
): void {
  const layout = computePrepLayoutForScene(theme, scene, {
    safeTop,
    safeBottom,
    logicalHeight,
  });
  drawPrep(context, theme, layout, scene, scene.pageIndex ?? 0, camera ?? null);
}

export interface TechChoiceResolveEvent {
  readonly trigger: TechTrigger;
  readonly applied: boolean;
  readonly alreadyConfirmed: boolean;
  readonly optionId: string | null;
  readonly usedProvisional: boolean;
  readonly tech: TechDelta | null;
  readonly message: string | null;
}

export interface TechChoiceCloseEvent {
  readonly reason: "close" | "system";
  readonly optionId: string | null;
}

export interface TechChoicePageOptions {
  readonly now?: () => number;
  readonly session?: TechSession;
  readonly config?: TechConfig;
  readonly state?: SideTechState;
  readonly stream?: Xorshift32Stream;
  readonly round?: number;
  readonly roundsTotal?: number;
  readonly prepScene?: PrepSceneModel;
  readonly prepCamera?: PrepMapCamera | null;
  readonly tables?: PrepTables;
  readonly theme?: UiTheme;
  readonly preferences?: UiPreferences;
  readonly systemInfo?: PlatformSystemInfo;
  readonly remainingSeconds?: () => number;
  readonly onResolve?: (event: TechChoiceResolveEvent) => void;
  readonly onClose?: (event: TechChoiceCloseEvent) => void;
  readonly onDetailOpen?: (optionId: string) => void;
  readonly onDetailClose?: (optionId: string) => void;
}

export interface TechChoicePageState {
  readonly screenId: typeof TECH_CHOICE_SCREEN_ID;
  readonly pageId: typeof TECH_CHOICE_PAGE_ID;
  readonly stateId: string;
  readonly round: number;
  readonly roundsTotal: number;
  readonly phaseLabel: string;
  readonly remainingSeconds: number;
  readonly remainingText: string;
  readonly countdownUrgent: boolean;
  readonly gold: number;
  readonly foodUsed: number;
  readonly foodCap: number;
  readonly poolStatus: TechOffer["poolStatus"];
  readonly optionCount: number;
  readonly defaultOptionId: string | null;
  readonly provisionalOptionId: string | null;
  readonly confirmedOptionId: string | null;
  readonly confirmed: boolean;
  readonly panelClosed: boolean;
  readonly closed: boolean;
  readonly banner: TechBannerView | null;
  readonly notice: TechNotice | null;
  readonly cards: readonly TechCardView[];
  readonly detailOpen: boolean;
  readonly detailOptionId: string | null;
  readonly detail: TechDetailModel | null;
  readonly lastResolution: TechResolution | null;
  readonly lastAction: string | null;
  readonly actionCount: number;
  readonly safeArea: SafeAreaInsets;
  readonly layout: TechChoiceLayout | null;
  readonly detailLayout: TechDetailLayout | null;
}

export interface TechChoicePage extends Page {
  getSession(): TechSession;
  getState(): TechChoicePageState;
  openDetail(optionId: string): boolean;
  closeDetail(): void;
  reopen(): void;
  handleDeadline(): TechAppliedResult;
  handleLock(): TechAppliedResult;
  setRemainingSecondsProvider(provider: () => number): void;
}

function resolveChoiceStateId(
  session: TechSession,
  closed: boolean,
  detailOpen: boolean,
): string {
  const state = session.getState();
  const offer = state.offer;
  if (offer && offer.poolStatus !== "full" && state.confirmedOptionId === null) {
    return "SCR06-T07";
  }
  if (state.confirmedOptionId !== null) {
    const resolution = session.getLastResolution();
    if (resolution && resolution.trigger === "timeout") {
      return resolution.usedProvisional ? "SCR06-T04" : "SCR06-T05";
    }
    return "SCR06-T03";
  }
  if (detailOpen) return "SCR06-T01";
  if (closed || state.panelClosed) return "SCR06-T06";
  if (state.provisionalOptionId !== null) return "SCR06-T02";
  return "SCR06-T01";
}

export function createTechChoicePage(
  options: TechChoicePageOptions = {},
): TechChoicePage {
  const session =
    options.session ??
    createTechSession({
      config: options.config as TechConfig,
      state: options.state,
    });
  const config = session.getConfig();
  if (
    options.session === undefined &&
    options.stream !== undefined &&
    options.round !== undefined &&
    session.getState().offer === null
  ) {
    session.openRound(options.round, options.stream);
  }
  const theme = options.theme ?? createTheme(options.preferences);
  const now = options.now ?? Date.now;
  const roundsTotal =
    options.roundsTotal ??
    (typeof options.prepScene?.roundsTotal === "number"
      ? options.prepScene.roundsTotal
      : 10);
  let remainingProvider: () => number =
    options.remainingSeconds ??
    (() => options.prepScene?.countdownSeconds ?? 30);
  let detailOptionId: string | null = null;
  let closed = false;
  let enteredAt: number | null = null;
  let lastAction: string | null = null;
  let actionCount = 0;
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
  let pressStart: { readonly x: number; readonly y: number } | null = null;
  let cardMotion: {
    readonly optionId: string;
    readonly phase: "select" | "confirm";
    readonly startedAt: number;
    readonly durationMs: number;
  } | null = null;
  let detailStartedAt: number | null = null;

  const startCardMotion = (
    optionId: string,
    phase: "select" | "confirm",
  ): void => {
    const durationMs =
      phase === "select" ? theme.motion.glyphSelect : theme.motion.techConfirm;
    cardMotion =
      durationMs > 0
        ? Object.freeze({
            optionId,
            phase,
            startedAt: now(),
            durationMs,
          })
        : null;
  };

  const baseScene = (): PrepSceneModel => {
    const state = session.getState();
    const round = state.offer?.round ?? options.round ?? 1;
    if (options.prepScene) {
      return Object.freeze({
        ...options.prepScene,
        round,
        phaseLabel: "科技",
        lockState: "none",
        notice: null,
      });
    }
    return createDefaultPrepScene({
      stateId: "SCR06-T01",
      round,
      phaseLabel: "科技",
      countdownSeconds: remainingProvider(),
      lockState: "none",
      notice: null,
    });
  };

  const currentRemaining = (): number => {
    const value = remainingProvider();
    return Number.isFinite(value) ? Math.max(0, value) : 0;
  };

  const buildModel = (): TechOfferModel =>
    buildTechOfferModel(
      config,
      session.getState(),
      options.tables,
      session.getNotice(),
    );

  const layoutInput = () => {
    const scene = baseScene();
    const state = session.getState();
    return {
      round: state.offer?.round ?? scene.round,
      roundsTotal,
      phaseLabel: "科技",
      gold: scene.gold,
      foodUsed: scene.foodUsed,
      foodCap: scene.foodCap,
      remainingSeconds: currentRemaining(),
      options: { safeTop: safeArea.topStart, safeBottom: safeArea.bottomSafe, logicalHeight: safeArea.logicalHeight, capsule: safeArea.capsule },
    };
  };

  const computeLayout = (model: TechOfferModel): TechChoiceLayout =>
    computeTechChoiceLayout(theme, model, layoutInput());

  const detailModel = (): TechDetailModel | null => {
    if (detailOptionId === null) return null;
    return buildTechDetailModel(
      config,
      session.getState(),
      detailOptionId,
      options.tables,
    );
  };

  const computeDetailLayout = (
    model: TechDetailModel,
  ): TechDetailLayout =>
    computeTechDetailLayout(theme, model, {
      safeTop: safeArea.topStart,
      safeBottom: safeArea.bottomSafe,
      logicalHeight: safeArea.logicalHeight,
      topBarBottom: safeArea.topStart + TECH_CHOICE_TOP_BAR_HEIGHT,
    });

  const emitResolve = (trigger: TechTrigger, result: TechAppliedResult): void => {
    if (!result.ok || !result.applied || !result.tech) return;
    const state = session.getState();
    const resolution = session.getLastResolution();
    const message =
      result.applied && result.tech
        ? confirmMessage(
            trigger,
            result.tech,
            resolution?.usedProvisional ?? false,
          )
        : null;
    options.onResolve?.({
      trigger,
      applied: result.applied,
      alreadyConfirmed: result.alreadyConfirmed,
      optionId: state.confirmedOptionId,
      usedProvisional: resolution?.usedProvisional ?? false,
      tech: result.tech,
      message,
    });
    if (result.applied && state.confirmedOptionId !== null) {
      startCardMotion(state.confirmedOptionId, "confirm");
    }
  };

  const openDetail = (optionId: string): boolean => {
    const state = session.getState();
    const offer = state.offer;
    if (!offer || !offer.options.some((item) => item.optionId === optionId)) {
      return false;
    }
    detailOptionId = optionId;
    detailStartedAt = theme.preferences.reducedMotion ? null : now();
    lastAction = "detail-open";
    actionCount += 1;
    options.onDetailOpen?.(optionId);
    return true;
  };

  const closeDetail = (): void => {
    if (detailOptionId === null) return;
    const previous = detailOptionId;
    detailOptionId = null;
    detailStartedAt = null;
    lastAction = "detail-close";
    actionCount += 1;
    options.onDetailClose?.(previous);
  };

  const doConfirm = (optionId?: string): TechAppliedResult => {
    const before = session.getState();
    if (before.confirmedOptionId !== null) {
      return session.confirm(optionId);
    }
    const result = session.confirm(optionId);
    if (result.ok) {
      lastAction = "confirm";
      actionCount += 1;
      emitResolve("confirm", result);
    }
    return result;
  };

  const doClose = (reason: "close" | "system"): void => {
    if (closed) return;
    const state = session.closePanel();
    closed = true;
    detailOptionId = null;
    lastAction = reason === "system" ? "back" : "close";
    actionCount += 1;
    options.onClose?.({ reason, optionId: state.provisionalOptionId ?? state.confirmedOptionId ?? null });
  };

  const handleTap = (x: number, y: number): boolean => {
    const model = buildModel();
    const layout = computeLayout(model);

    if (detailOptionId !== null) {
      const detail = detailModel();
      if (!detail) {
        detailOptionId = null;
        return true;
      }
      const detailLayout = computeDetailLayout(detail);
      const hit = hitTestTechDetail(detailLayout, x, y);
      if (hit === null || hit.type === "inside") return true;
      if (hit.type === "close" || hit.type === "backdrop") {
        closeDetail();
        return true;
      }
      if (hit.type === "confirm") {
        const result = doConfirm(detail.optionId);
        if (result.ok) {
          closeDetail();
        }
        return true;
      }
      return true;
    }

    const hit = hitTestTechChoice(layout, model.cards, x, y);
    if (!hit) {
      doClose("close");
      return true;
    }
    switch (hit.type) {
      case "close":
        doClose("close");
        return true;
      case "confirm": {
        doConfirm();
        return true;
      }
      case "card-detail":
        openDetail(hit.optionId);
        return true;
      case "card": {
        const card = model.cards.find((item) => item.optionId === hit.optionId);
        if (!card || card.state === "confirmed" || card.state === "disabled") {
          return true;
        }
        const result = session.select(hit.optionId);
        if (result.ok) {
          startCardMotion(hit.optionId, "select");
          lastAction = "provisional";
          actionCount += 1;
        }
        return true;
      }
      case "panel":
        return true;
    }
  };

  const page: TechChoicePage = {
    id: TECH_CHOICE_PAGE_ID,
    onEnter() {
      if (enteredAt === null) {
        enteredAt = now();
      }
    },
    render(frame: RenderContext) {
      safeArea = computeSafeAreaInsets(options.systemInfo, frame.viewport);
      const scene = baseScene();
      const context = frame.context;
      context.save();
      context.fillStyle = token(theme, "bg/base");
      context.fillRect(0, 0, LOGICAL_WIDTH, frame.logicalHeight);
      context.restore();
      renderPrepBackdrop(
        context,
        theme,
        scene,
        safeArea.topStart,
        safeArea.bottomSafe,
        safeArea.logicalHeight,
        options.prepCamera ?? null,
      );
      if (closed) {
        return;
      }
      const sheetProgress =
        enteredAt === null || theme.preferences.reducedMotion
          ? 1
          : Math.max(
              0,
              Math.min(1, (frame.now - enteredAt) / TECH_SHEET_IN_MS),
            );
      const sheetEased = easeOutCubic(sheetProgress);
      const veilTop = safeArea.topStart + TECH_CHOICE_TOP_BAR_HEIGHT;
      context.save();
      context.globalAlpha = TECH_VEIL_ALPHA * sheetEased;
      context.fillStyle = token(theme, "bg/base");
      context.fillRect(
        0,
        veilTop,
        LOGICAL_WIDTH,
        frame.logicalHeight - veilTop,
      );
      context.restore();
      const model = buildModel();
      const layout = computeLayout(model);
      drawTechTopBar(context, theme, layout);
      let activeCardMotion: TechCardMotion | undefined;
      if (cardMotion) {
        const raw = (frame.now - cardMotion.startedAt) / cardMotion.durationMs;
        const progress = Number.isFinite(raw)
          ? Math.max(0, Math.min(1, raw))
          : 1;
        if (progress >= 1) {
          cardMotion = null;
        } else {
          activeCardMotion = {
            optionId: cardMotion.optionId,
            phase: cardMotion.phase,
            progress,
          };
        }
      }
      const panelOffsetY =
        sheetProgress >= 1 || typeof context.translate !== "function"
          ? 0
          : (1 - sheetEased) * (layout.panelRect.height + 80);
      context.save();
      if (panelOffsetY !== 0) {
        context.translate?.(0, panelOffsetY);
      }
      drawTechChoicePanel(context, theme, layout, model, activeCardMotion);
      context.restore();
      if (detailOptionId !== null) {
        const detail = detailModel();
        if (detail) {
          const detailLayout = computeDetailLayout(detail);
          let detailProgress = 1;
          if (
            detailStartedAt !== null &&
            !theme.preferences.reducedMotion
          ) {
            const raw =
              (frame.now - detailStartedAt) / TECH_DETAIL_MOTION_MS;
            detailProgress = Number.isFinite(raw)
              ? Math.max(0, Math.min(1, raw))
              : 1;
            if (detailProgress >= 1) {
              detailStartedAt = null;
            }
          }
          if (detailProgress < 1) {
            const eased = easeOutCubic(detailProgress);
            const canScale =
              typeof context.translate === "function" &&
              typeof context.scale === "function";
            context.save();
            context.globalAlpha =
              context.globalAlpha * (0.2 + 0.8 * eased);
            if (canScale) {
              const centerX = detailLayout.cardRect.x + detailLayout.cardRect.width / 2;
              const centerY = detailLayout.cardRect.y + detailLayout.cardRect.height / 2;
              const scale = 0.96 + 0.04 * eased;
              context.translate?.(centerX, centerY);
              context.scale?.(scale, scale);
              context.translate?.(-centerX, -centerY);
            }
            drawTechDetail(context, theme, detailLayout, detail);
            context.restore();
          } else {
            drawTechDetail(context, theme, detailLayout, detail);
          }
        }
      }
    },
    onInput(input: TouchInput) {
      if (input.type === "start") {
        pressStart = { x: input.x, y: input.y };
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
        pressStart = null;
        return true;
      }
      if (input.type === "longPress") {
        if (closed || detailOptionId !== null) return true;
        const model = buildModel();
        const layout = computeLayout(model);
        if (
          pointInRect(layout.closeHitRect, input.x, input.y) ||
          !pointInRect(layout.panelRect, input.x, input.y)
        ) {
          doClose("close");
          return true;
        }
        for (let index = 0; index < layout.cardRects.length; index += 1) {
          const rect = layout.cardRects[index];
          const card = model.cards[index];
          if (!card) continue;
          if (pointInRect(rect, input.x, input.y)) {
            openDetail(card.optionId);
            return true;
          }
        }
        return true;
      }
      if (input.type === "tap") {
        if (closed) return true;
        return handleTap(input.x, input.y);
      }
      return false;
    },
    handleBack() {
      if (closed) return false;
      if (detailOptionId !== null) {
        closeDetail();
        return true;
      }
      doClose("system");
      return true;
    },
    getSession() {
      return session;
    },
    openDetail,
    closeDetail,
    reopen() {
      session.reopenPanel();
      closed = false;
      enteredAt = now();
      lastAction = "reopen";
      actionCount += 1;
    },
    handleDeadline() {
      const result = session.resolveDeadline();
      if (result.ok) {
        lastAction = "timeout";
        actionCount += 1;
        emitResolve("timeout", result);
      }
      return result;
    },
    handleLock() {
      const result = session.commitOnLock();
      if (result.ok) {
        lastAction = "lock-commit";
        actionCount += 1;
        emitResolve("lock", result);
      }
      return result;
    },
    setRemainingSecondsProvider(provider: () => number) {
      remainingProvider = provider;
    },
    getState() {
      const state = session.getState();
      const scene = baseScene();
      const model = buildModel();
      const layout = computeLayout(model);
      const detail = detailOptionId !== null ? detailModel() : null;
      const detailLayout = detail ? computeDetailLayout(detail) : null;
      const remaining = currentRemaining();
      const rounds = roundsTotal;
      return Object.freeze({
        screenId: TECH_CHOICE_SCREEN_ID,
        pageId: TECH_CHOICE_PAGE_ID,
        stateId: resolveChoiceStateId(session, closed, detailOptionId !== null),
        round: state.offer?.round ?? scene.round,
        roundsTotal: rounds,
        phaseLabel: "科技",
        remainingSeconds: remaining,
        remainingText: `${pad2(remaining)}s`,
        countdownUrgent: remaining <= 5,
        gold: scene.gold,
        foodUsed: scene.foodUsed,
        foodCap: scene.foodCap,
        poolStatus: state.offer?.poolStatus ?? "empty",
        optionCount: model.cards.length,
        defaultOptionId: model.defaultOptionId,
        provisionalOptionId: state.provisionalOptionId,
        confirmedOptionId: state.confirmedOptionId,
        confirmed: model.confirmed,
        panelClosed: state.panelClosed,
        closed,
        banner: model.banner,
        notice: session.getNotice(),
        cards: model.cards,
        detailOpen: detailOptionId !== null,
        detailOptionId,
        detail,
        lastResolution: session.getLastResolution(),
        lastAction,
        actionCount,
        safeArea,
        layout,
        detailLayout,
      });
    },
  };
  return page;
}

export function openTechChoicePage(
  app: AppShell,
  options: TechChoicePageOptions = {},
): TechChoicePage {
  const page = createTechChoicePage(options);
  app.pushPage(page, "none");
  return page;
}

export {
  closeTechPanel,
  commitTechOnLock,
  confirmTech,
  drawTechOffer,
  previewTechChoice,
  resolveTechDeadline,
  setProvisionalTech,
};
export type {
  DrawTechOfferResult,
  ProvisionalTechResult,
  SelectedTech,
  SideTechState,
  TechAppliedResult,
  TechConfig,
  TechDelta,
  TechFailure,
  TechOffer,
  TechOption,
  TechPreviewResult,
  TechTrigger,
};
