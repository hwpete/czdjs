import { DROP_FIXED_SCALE, createDropWeightModel } from "../drops/index.ts";
import type { DropWeightModel } from "../drops/index.ts";
import {
  buildLoadoutState,
  createDefaultLoadout,
  createLoadoutCatalog,
  createWorkingLoadout,
  validateLoadout,
} from "../loadout/index.ts";
import type {
  LoadoutCatalog,
  LoadoutState,
  LoadoutValidation,
  WorkingLoadout,
} from "../loadout/index.ts";
import {
  applyStarUpgradeToDraft,
  buildStarUpgradeQuote,
  createProgressionCatalog,
  starUpgradeStatusText,
} from "../progression/index.ts";
import type {
  ProgressionCatalog,
  StarKind,
  StarUpgradeApplied,
  StarUpgradeFailure,
  StarUpgradeQuote,
} from "../progression/index.ts";
import { deriveStreamSeed, sampleWeighted, Xorshift32Stream } from "../rng/index.ts";
import { cloneSaveData } from "../save/index.ts";
import type {
  SaveData,
  SaveFailure,
  SaveStore,
} from "../save/index.ts";
import type { Platform } from "../../platform/types.ts";

export type MetaTableRows = Readonly<
  Record<string, readonly Record<string, unknown>[]>
>;

export type MetaTargetType = "general" | "weapon" | "armor";
export type MetaOutcome = "player_win" | "ai_win" | "draw" | "aborted";
export type MetaHistoryOutcome = "win" | "loss" | "draw";

export const META_BASE_DROP_COUNT = 1 as const;
export const META_UNLOCK_ACK_LABEL = "知道了" as const;
export const META_UNLOCK_SKIP_LABEL = "一键跳过" as const;
export const META_UNLOCK_CONTINUE_LABEL = "前往阵容" as const;
export const META_UNLOCK_AUTO_REPLACES_LOADOUT = false as const;
export const META_UNLOCK_BLOCKS_HOME = false as const;
export const TEACHING_TOTAL_STEPS = 6 as const;
export const META_HISTORY_STORAGE_KEY = "czdjs.meta.match_history.v1" as const;
export const META_HISTORY_VERSION = 1 as const;

export const META_OUTCOME_LABELS: Readonly<Record<MetaHistoryOutcome, string>> =
  Object.freeze({
    win: "胜利",
    loss: "失败",
    draw: "平局",
  });

export const META_REASON_LABELS: Readonly<Record<string, string>> =
  Object.freeze({
    wall_broken: "破墙",
    double_wall: "双墙同破",
    final_ratio: "城墙血量比例",
    ratio_draw: "比例相同判平",
    tick_limit: "回合上限",
    quit: "主动退出",
    process_killed: "进程终止",
    exception: "异常退出",
  });

export class MetaConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MetaConfigError";
  }
}

export class MetaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MetaError";
  }
}

export type MetaFailureCode =
  | "not_ready"
  | "invalid_input"
  | "confirmation_required"
  | "invalid_step"
  | "step_out_of_order"
  | "history_failed"
  | "invalid_target"
  | "config_not_ready"
  | "invalid_star"
  | "max_star"
  | "insufficient_tokens"
  | "insufficient_fragments"
  | "stale_star"
  | SaveFailure["code"];

export interface MetaFailure {
  readonly ok: false;
  readonly code: MetaFailureCode;
  readonly message: string;
}

export interface MetaSuccess<T> {
  readonly ok: true;
  readonly value: T;
}

export type MetaResult<T> = MetaSuccess<T> | MetaFailure;

function metaFail(code: MetaFailureCode, message: string): MetaFailure {
  return Object.freeze({ ok: false, code, message });
}

function metaOk<T>(value: T): MetaSuccess<T> {
  return Object.freeze({ ok: true, value });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function freezeArray<T>(items: T[]): readonly T[] {
  return Object.freeze(items);
}

export interface MetaDropTarget {
  readonly fragmentId: string;
  readonly targetType: MetaTargetType;
  readonly targetId: string;
  readonly name: string;
  readonly unlockThreshold: number;
  readonly dropWeight: number;
  readonly rawDropWeight: number;
  readonly onlyOnWin: boolean;
  readonly roundGate: number;
  readonly enabled: boolean;
  readonly configOrder: number;
}

export interface MetaCatalog {
  readonly loadout: LoadoutCatalog;
  readonly progression: ProgressionCatalog;
  readonly dropModel: DropWeightModel;
  readonly targets: readonly MetaDropTarget[];
  readonly bonusChance: number;
  readonly rawBonusChance: number;
  readonly bonusCount: number;
  readonly firstWinReward: number;
  readonly unitTokenWin: number;
  readonly unitTokenDraw: number;
  readonly unitTokenLoss: number;
  readonly unitTokenFirstWin: number;
  getTarget(fragmentId: string): MetaDropTarget | null;
}

function requireRows(
  tables: MetaTableRows,
  name: string,
): readonly Record<string, unknown>[] {
  const rows = tables[name];
  if (!Array.isArray(rows)) {
    throw new MetaConfigError(`missing table: ${name}`);
  }
  for (let index = 0; index < rows.length; index += 1) {
    if (!isRecord(rows[index])) {
      throw new MetaConfigError(`${name} row ${index + 1} must be an object`);
    }
  }
  return rows;
}

function readModeParamInt(tables: MetaTableRows, key: string, fallback: number): number {
  const rows = requireRows(tables, "mode_params");
  for (const row of rows) {
    if (row.key === key) {
      const value = row.value;
      if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0) {
        return value;
      }
      throw new MetaConfigError(`mode_params.${key} must be a non-negative integer`);
    }
  }
  return fallback;
}

function readFirstWinReward(tables: MetaTableRows): number {
  const rows = requireRows(tables, "mode_params");
  let value: unknown = undefined;
  for (const row of rows) {
    if (row.key === "first_win_reward") {
      value = row.value;
      break;
    }
  }
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < 0
  ) {
    throw new MetaConfigError(
      "mode_params.first_win_reward must be a non-negative integer",
    );
  }
  return value;
}

function buildNameMap(
  rows: readonly Record<string, unknown>[],
  label: string,
): Map<string, string> {
  const map = new Map<string, string>();
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index];
    const id = row.id;
    const name = row.name;
    if (typeof id !== "string" || id.length === 0) {
      throw new MetaConfigError(`${label}[${index}].id must be a non-empty string`);
    }
    if (typeof name !== "string" || name.length === 0) {
      throw new MetaConfigError(`${label}[${index}].name must be a non-empty string`);
    }
    map.set(id, name);
  }
  return map;
}

export function createMetaCatalog(tables: MetaTableRows): MetaCatalog {
  const loadout = createLoadoutCatalog(tables);
  const progression = createProgressionCatalog(tables);
  const dropModel = createDropWeightModel(tables);
  const firstWinReward = readFirstWinReward(tables);
  const unitTokenWin = readModeParamInt(tables, "unit_token_win", 3);
  const unitTokenDraw = readModeParamInt(tables, "unit_token_draw", 1);
  const unitTokenLoss = readModeParamInt(tables, "unit_token_loss", 1);
  const unitTokenFirstWin = readModeParamInt(tables, "unit_token_first_win", 2);
  const generalNames = buildNameMap(requireRows(tables, "generals"), "generals");
  const equipmentNames = buildNameMap(requireRows(tables, "equipment"), "equipment");

  const targets: MetaDropTarget[] = [];
  for (let index = 0; index < dropModel.entries.length; index += 1) {
    const entry = dropModel.entries[index];
    const name =
      entry.targetType === "general"
        ? generalNames.get(entry.targetId)
        : equipmentNames.get(entry.targetId);
    if (name === undefined) {
      throw new MetaConfigError(
        `drops_unlocks target not found: ${entry.targetType}/${entry.targetId}`,
      );
    }
    targets.push(
      Object.freeze({
        fragmentId: entry.fragmentId,
        targetType: entry.targetType,
        targetId: entry.targetId,
        name,
        unlockThreshold: entry.unlockThreshold,
        dropWeight: entry.dropWeight,
        rawDropWeight: entry.rawDropWeight,
        onlyOnWin: entry.onlyOnWin,
        roundGate: entry.roundGate,
        enabled: entry.enabled,
        configOrder: index,
      }),
    );
  }

  const frozenTargets = archiveTargets(targets);
  return Object.freeze({
    loadout,
    progression,
    dropModel,
    targets: frozenTargets,
    bonusChance: dropModel.bonusChance,
    rawBonusChance: dropModel.rawBonusChance,
    bonusCount: dropModel.bonusCount,
    firstWinReward,
    unitTokenWin,
    unitTokenDraw,
    unitTokenLoss,
    unitTokenFirstWin,
    getTarget(fragmentId: string): MetaDropTarget | null {
      for (const target of frozenTargets) {
        if (target.fragmentId === fragmentId) return target;
      }
      return null;
    },
  });
}

function archiveTargets(targets: MetaDropTarget[]): readonly MetaDropTarget[] {
  return Object.freeze(targets);
}

function unlockedListFor(
  save: SaveData,
  targetType: MetaTargetType,
): string[] {
  if (targetType === "general") return save.unlocked.generals;
  if (targetType === "weapon") return save.unlocked.weapons;
  return save.unlocked.armors;
}

export function isTargetUnlocked(
  save: Pick<SaveData, "unlocked">,
  target: Pick<MetaDropTarget, "targetType" | "targetId">,
): boolean {
  if (target.targetType === "general") {
    return save.unlocked.generals.includes(target.targetId);
  }
  if (target.targetType === "weapon") {
    return save.unlocked.weapons.includes(target.targetId);
  }
  return save.unlocked.armors.includes(target.targetId);
}

function unlockTarget(save: SaveData, target: MetaDropTarget): boolean {
  const list = unlockedListFor(save, target.targetType);
  if (list.includes(target.targetId)) return false;
  list.push(target.targetId);
  return true;
}

export interface FragmentProgressItem {
  readonly fragmentId: string;
  readonly targetType: MetaTargetType;
  readonly targetId: string;
  readonly name: string;
  readonly current: number;
  readonly threshold: number;
  readonly remaining: number;
  readonly shown: number;
  readonly text: string;
  readonly progress: number;
  readonly unlocked: boolean;
  readonly state: "locked" | "unlockable" | "owned";
}

export function buildFragmentProgress(
  catalog: MetaCatalog,
  save: Pick<SaveData, "fragments" | "unlocked">,
): readonly FragmentProgressItem[] {
  const items: FragmentProgressItem[] = [];
  for (const target of catalog.targets) {
    const raw = save.fragments[target.fragmentId];
    const current =
      typeof raw === "number" && Number.isFinite(raw)
        ? Math.max(0, Math.floor(raw))
        : 0;
    const threshold = target.unlockThreshold;
    const unlocked = isTargetUnlocked(save, target);
    const shown = threshold > 0 ? Math.min(current, threshold) : current;
    const remaining = threshold > 0 ? Math.max(0, threshold - current) : 0;
    const state = unlocked
      ? "owned"
      : threshold > 0 && current >= threshold
        ? "unlockable"
        : "locked";
    const progress =
      threshold > 0
        ? Math.max(0, Math.min(1, current / threshold))
        : unlocked
          ? 1
          : 0;
    items.push(
      Object.freeze({
        fragmentId: target.fragmentId,
        targetType: target.targetType,
        targetId: target.targetId,
        name: target.name,
        current,
        threshold,
        remaining,
        shown,
        text: threshold > 0 ? `${shown}/${threshold}` : `${current}`,
        progress,
        unlocked,
        state,
      }),
    );
  }
  return freezeArray(items);
}

export interface UnlockNotice {
  readonly fragmentId: string;
  readonly targetType: MetaTargetType;
  readonly targetId: string;
  readonly name: string;
  readonly threshold: number;
  readonly fragmentsAtUnlock: number;
  readonly message: string;
}

function buildUnlockNotice(
  target: MetaDropTarget,
  fragmentsAtUnlock: number,
): UnlockNotice {
  return Object.freeze({
    fragmentId: target.fragmentId,
    targetType: target.targetType,
    targetId: target.targetId,
    name: target.name,
    threshold: target.unlockThreshold,
    fragmentsAtUnlock,
    message: `${target.name}已解锁，可前往阵容调整`,
  });
}

function compareUnlockOrder(
  left: UnlockNotice,
  right: UnlockNotice,
  catalog: MetaCatalog,
): number {
  if (left.threshold !== right.threshold) {
    return left.threshold - right.threshold;
  }
  const leftTarget = catalog.getTarget(left.fragmentId);
  const rightTarget = catalog.getTarget(right.fragmentId);
  const leftOrder = leftTarget?.configOrder ?? Number.MAX_SAFE_INTEGER;
  const rightOrder = rightTarget?.configOrder ?? Number.MAX_SAFE_INTEGER;
  if (leftOrder !== rightOrder) return leftOrder - rightOrder;
  return left.fragmentId < right.fragmentId
    ? -1
    : left.fragmentId > right.fragmentId
      ? 1
      : 0;
}

export function buildUnlockQueue(
  catalog: MetaCatalog,
  unlocks: readonly UnlockNotice[],
): readonly UnlockNotice[] {
  const sorted = [...unlocks].sort((left, right) =>
    compareUnlockOrder(left, right, catalog),
  );
  return freezeArray(sorted);
}

export function acknowledgeUnlock(
  queue: readonly UnlockNotice[],
  targetId?: string,
): readonly UnlockNotice[] {
  if (queue.length === 0) return freezeArray([]);
  if (targetId === undefined) {
    return freezeArray(queue.slice(1));
  }
  const remaining = queue.filter(
    (item) => item.targetId !== targetId && item.fragmentId !== targetId,
  );
  return freezeArray(remaining);
}

export function skipUnlockQueue(
  queue: readonly UnlockNotice[],
): readonly UnlockNotice[] {
  void queue;
  return freezeArray([]);
}

export type DropOrder = "base" | "bonus" | "first_win";

export interface DropAward {
  readonly order: DropOrder;
  readonly fragmentId: string | null;
  readonly targetType: MetaTargetType | null;
  readonly targetId: string | null;
  readonly name: string;
  readonly threshold: number;
  readonly fragmentsAfter: number;
  readonly unlocked: boolean;
  readonly skipped: boolean;
  readonly skipReason: "pool_empty" | null;
}

export interface FirstWinSummary {
  readonly applicable: boolean;
  readonly granted: boolean;
  readonly skippedPoolEmpty: boolean;
  readonly rewardCount: number;
}

export interface BonusRollSummary {
  readonly chance: number;
  readonly success: boolean;
}

export interface WallRatios {
  readonly player: number;
  readonly enemy: number;
}

export interface MatchHistoryFragment {
  readonly order: DropOrder;
  readonly fragmentId: string;
  readonly targetType: MetaTargetType;
  readonly targetId: string;
  readonly name: string;
}

export interface MatchHistoryEntry {
  readonly matchId: string;
  readonly outcome: MetaHistoryOutcome;
  readonly reason: string;
  readonly reasonLabel: string;
  readonly round: number;
  readonly fragments: readonly MatchHistoryFragment[];
  readonly unlockedTargetIds: readonly string[];
  readonly firstWinGranted: boolean;
  readonly poolExhausted: boolean;
  readonly occurredAt: string;
  readonly wallRatios: WallRatios | null;
  readonly summary: string;
  readonly matchesPlayed: number;
  readonly wins: number;
}

export interface MatchSettlementInput {
  readonly matchId: string;
  readonly outcome: MetaOutcome;
  readonly reason: string;
  readonly round?: number;
  readonly rewardsEligible?: boolean;
  readonly countsStats?: boolean;
  readonly writesFirstWin?: boolean;
  readonly aborted?: boolean;
  readonly abortReason?: string | null;
  readonly kind?: "normal" | "teaching";
  readonly occurredAt?: string;
  readonly wallRatios?: WallRatios | null;
  readonly matchSeed?: number;
  readonly stream?: Xorshift32Stream;
}

export interface MatchSettlementEffects {
  readonly applied: boolean;
  readonly skippedReason: "aborted" | "teaching" | null;
  readonly matchId: string;
  readonly outcome: MetaOutcome;
  readonly historyOutcome: MetaHistoryOutcome | null;
  readonly reason: string;
  readonly round: number;
  readonly rewardsEligible: boolean;
  readonly rewards: readonly DropAward[];
  readonly unlocks: readonly UnlockNotice[];
  readonly unlockQueue: readonly UnlockNotice[];
  readonly fragmentsEarned: number;
  readonly poolExhausted: boolean;
  readonly bonusRoll: BonusRollSummary | null;
  readonly firstWin: FirstWinSummary;
  readonly tokenAward: { readonly earned: number; readonly tokensAfter: number };
  readonly countsStats: boolean;
  readonly meta: { readonly matches_played: number; readonly wins: number };
  readonly historyEntry: MatchHistoryEntry | null;
}

function assertInput(input: MatchSettlementInput): void {
  if (typeof input.matchId !== "string" || input.matchId.length === 0) {
    throw new MetaError("matchId must be a non-empty string");
  }
  if (
    input.outcome !== "player_win" &&
    input.outcome !== "ai_win" &&
    input.outcome !== "draw" &&
    input.outcome !== "aborted"
  ) {
    throw new MetaError(`invalid match outcome: ${String(input.outcome)}`);
  }
  if (typeof input.reason !== "string" || input.reason.length === 0) {
    throw new MetaError("reason must be a non-empty string");
  }
  if (
    input.round !== undefined &&
    (typeof input.round !== "number" ||
      !Number.isSafeInteger(input.round) ||
      input.round < 0)
  ) {
    throw new MetaError("round must be a non-negative safe integer");
  }
  if (input.kind !== undefined && input.kind !== "normal" && input.kind !== "teaching") {
    throw new MetaError(`invalid settlement kind: ${String(input.kind)}`);
  }
  if (input.wallRatios !== undefined && input.wallRatios !== null) {
    const ratios = input.wallRatios;
    if (
      !isRecord(ratios) ||
      typeof ratios.player !== "number" ||
      !Number.isFinite(ratios.player) ||
      typeof ratios.enemy !== "number" ||
      !Number.isFinite(ratios.enemy)
    ) {
      throw new MetaError("wallRatios must contain finite player/enemy numbers");
    }
  }
}

function resolveStream(input: MatchSettlementInput): Xorshift32Stream {
  if (input.stream !== undefined) return input.stream;
  if (input.matchSeed !== undefined) {
    return new Xorshift32Stream(deriveStreamSeed(input.matchSeed, "drops"));
  }
  throw new MetaError(
    "reward settlement requires a drops stream or matchSeed",
  );
}

function eligibleDropTargets(
  catalog: MetaCatalog,
  save: SaveData,
  round: number,
): MetaDropTarget[] {
  const result: MetaDropTarget[] = [];
  for (const target of catalog.targets) {
    if (!target.enabled) continue;
    if (!target.onlyOnWin) continue;
    if (target.rawDropWeight <= 0) continue;
    if (target.unlockThreshold <= 0) continue;
    if (round < target.roundGate) continue;
    if (isTargetUnlocked(save, target)) continue;
    result.push(target);
  }
  return result;
}

function historyOutcomeFor(outcome: MetaOutcome): MetaHistoryOutcome {
  if (outcome === "player_win") return "win";
  if (outcome === "ai_win") return "loss";
  return "draw";
}

function buildHistorySummary(
  outcome: MetaHistoryOutcome,
  reason: string,
  fragments: readonly MatchHistoryFragment[],
  firstWinGranted: boolean,
  poolExhausted: boolean,
): string {
  const outcomeLabel = META_OUTCOME_LABELS[outcome];
  const reasonLabel = META_REASON_LABELS[reason] ?? reason;
  const fragmentText =
    fragments.length > 0
      ? `获得碎片：${fragments.map((item) => item.name).join("、")}`
      : poolExhausted
        ? "池空跳过碎片"
        : "未获得碎片";
  const firstWinText = firstWinGranted ? " · 首胜保底" : "";
  return `${outcomeLabel}（${reasonLabel}）· ${fragmentText}${firstWinText}`;
}

export interface ApplySettlementResult {
  readonly save: SaveData;
  readonly effects: MatchSettlementEffects;
}

function emptyFirstWin(): FirstWinSummary {
  return Object.freeze({
    applicable: false,
    granted: false,
    skippedPoolEmpty: false,
    rewardCount: 0,
  });
}

export function applyMatchSettlementToDraft(
  catalog: MetaCatalog,
  save: SaveData,
  input: MatchSettlementInput,
): MatchSettlementEffects {
  assertInput(input);
  const kind = input.kind ?? "normal";
  const aborted = input.aborted === true || input.outcome === "aborted";
  const round = input.round ?? 1;
  const baseRewardsEligible = input.rewardsEligible ?? input.outcome === "player_win";
  const rewardsEligible =
    !aborted &&
    kind === "normal" &&
    input.outcome === "player_win" &&
    baseRewardsEligible;
  const countsStats =
    !aborted &&
    kind === "normal" &&
    (input.countsStats ?? true);
  const writesFirstWin =
    !aborted &&
    kind === "normal" &&
    rewardsEligible &&
    (input.writesFirstWin ?? true);

  const skippedReason: "aborted" | "teaching" | null = aborted
    ? "aborted"
    : kind === "teaching"
      ? "teaching"
      : null;

  if (skippedReason !== null) {
    return Object.freeze({
      applied: false,
      skippedReason,
      matchId: input.matchId,
      outcome: input.outcome,
      historyOutcome: null,
      reason: input.reason,
      round,
      rewardsEligible: false,
      rewards: freezeArray([]),
      unlocks: freezeArray([]),
      unlockQueue: freezeArray([]),
      fragmentsEarned: 0,
      poolExhausted: false,
      bonusRoll: null,
      firstWin: emptyFirstWin(),
      tokenAward: Object.freeze({ earned: 0, tokensAfter: save.progression?.tokens ?? 0 }),
      countsStats: false,
      meta: Object.freeze({
        matches_played: save.meta.matches_played,
        wins: save.meta.wins,
      }),
      historyEntry: null,
    });
  }

  const rewards: DropAward[] = [];
  const unlocks: UnlockNotice[] = [];
  let skippedDraws = 0;
  let stream: Xorshift32Stream | null = null;

  const tryDraw = (order: DropOrder): DropAward => {
    const pool = eligibleDropTargets(catalog, save, round);
    if (pool.length === 0) {
      skippedDraws += 1;
      const skipped = Object.freeze({
        order,
        fragmentId: null,
        targetType: null,
        targetId: null,
        name: "",
        threshold: 0,
        fragmentsAfter: 0,
        unlocked: false,
        skipped: true,
        skipReason: "pool_empty" as const,
      });
      rewards.push(skipped);
      return skipped;
    }
    if (stream === null) stream = resolveStream(input);
    const ordered = pool
      .slice()
      .sort((left, right) => left.configOrder - right.configOrder);
    const selection = sampleWeighted(
      stream,
      ordered.map((target) => ({
        id: target.fragmentId,
        weight: target.rawDropWeight,
        value: target,
      })),
    );
    const target = selection.value;
    const nextCount = (save.fragments[target.fragmentId] ?? 0) + 1;
    save.fragments[target.fragmentId] = nextCount;
    let newlyUnlocked = false;
    if (
      target.unlockThreshold > 0 &&
      nextCount >= target.unlockThreshold &&
      !isTargetUnlocked(save, target)
    ) {
      newlyUnlocked = unlockTarget(save, target);
      if (newlyUnlocked) {
        unlocks.push(buildUnlockNotice(target, nextCount));
      }
    }
    const award = Object.freeze({
      order,
      fragmentId: target.fragmentId,
      targetType: target.targetType,
      targetId: target.targetId,
      name: target.name,
      threshold: target.unlockThreshold,
      fragmentsAfter: nextCount,
      unlocked: newlyUnlocked,
      skipped: false,
      skipReason: null,
    });
    rewards.push(award);
    return award;
  };

  let bonusRoll: BonusRollSummary | null = null;
  let firstWin: FirstWinSummary = emptyFirstWin();
  const firstWinFlagBefore = save.flags.first_win_rewarded;

  if (rewardsEligible) {
    for (let index = 0; index < META_BASE_DROP_COUNT; index += 1) {
      tryDraw("base");
    }

    const poolBeforeBonus = eligibleDropTargets(catalog, save, round);
    if (
      catalog.bonusCount > 0 &&
      catalog.rawBonusChance > 0 &&
      poolBeforeBonus.length > 0
    ) {
      if (stream === null) stream = resolveStream(input);
      const raw = stream.nextUint32();
      const scaled = Math.floor(
        (raw * DROP_FIXED_SCALE) / 0x100000000,
      );
      const success = scaled < catalog.rawBonusChance;
      bonusRoll = Object.freeze({ chance: catalog.bonusChance, success });
      if (success) {
        for (let index = 0; index < catalog.bonusCount; index += 1) {
          const award = tryDraw("bonus");
          if (award.skipped) break;
        }
      }
    }

    if (writesFirstWin && !save.flags.first_win_rewarded) {
      save.flags.first_win_rewarded = true;
      if (catalog.firstWinReward > 0) {
        let grantedCount = 0;
        let skippedPoolEmpty = false;
        for (let index = 0; index < catalog.firstWinReward; index += 1) {
          const award = tryDraw("first_win");
          if (award.skipped) {
            skippedPoolEmpty = true;
            break;
          }
          grantedCount += 1;
        }
        firstWin = Object.freeze({
          applicable: true,
          granted: grantedCount > 0,
          skippedPoolEmpty,
          rewardCount: grantedCount,
        });
      } else {
        firstWin = Object.freeze({
          applicable: true,
          granted: false,
          skippedPoolEmpty: false,
          rewardCount: 0,
        });
      }
    }
  }

  const fragmentProgress = buildFragmentProgress(catalog, save);
  const unlockQueue = buildUnlockQueue(catalog, unlocks);
  const awardedFragments = rewards.filter((award) => !award.skipped);
  const poolExhausted = rewardsEligible && skippedDraws > 0;

  let historyEntry: MatchHistoryEntry | null = null;
  if (countsStats) {
    save.meta.matches_played += 1;
    if (input.outcome === "player_win") {
      save.meta.wins += 1;
    }
    const historyOutcome = historyOutcomeFor(input.outcome);
    const historyFragments: MatchHistoryFragment[] = [];
    for (const award of awardedFragments) {
      if (
        award.fragmentId === null ||
        award.targetType === null ||
        award.targetId === null
      ) {
        continue;
      }
      historyFragments.push(
        Object.freeze({
          order: award.order,
          fragmentId: award.fragmentId,
          targetType: award.targetType,
          targetId: award.targetId,
          name: award.name,
        }),
      );
    }
    const reasonLabel = META_REASON_LABELS[input.reason] ?? input.reason;
    historyEntry = Object.freeze({
      matchId: input.matchId,
      outcome: historyOutcome,
      reason: input.reason,
      reasonLabel,
      round,
      fragments: freezeArray(historyFragments),
      unlockedTargetIds: freezeArray(
        unlocks.map((notice) => notice.targetId),
      ),
      firstWinGranted: firstWin.granted,
      poolExhausted,
      occurredAt: input.occurredAt ?? "",
      wallRatios:
        input.wallRatios === undefined || input.wallRatios === null
          ? null
          : Object.freeze({
              player: input.wallRatios.player,
              enemy: input.wallRatios.enemy,
            }),
      summary: buildHistorySummary(
        historyOutcome,
        input.reason,
        historyFragments,
        firstWin.granted,
        poolExhausted,
      ),
      matchesPlayed: save.meta.matches_played,
      wins: save.meta.wins,
    });
  }

  let tokenEarned = 0;
  if (countsStats) {
    if (input.outcome === "player_win") {
      tokenEarned += catalog.unitTokenWin;
      if (writesFirstWin && !firstWinFlagBefore) {
        tokenEarned += catalog.unitTokenFirstWin;
      }
    } else if (input.outcome === "draw") {
      tokenEarned += catalog.unitTokenDraw;
    } else if (input.outcome === "ai_win") {
      tokenEarned += catalog.unitTokenLoss;
    }
    if (tokenEarned > 0) {
      if (!save.progression) {
        save.progression = { unit_stars: {}, general_stars: {}, tokens: 0 };
      }
      save.progression.tokens += tokenEarned;
    }
  }
  const tokenAward = Object.freeze({
    earned: tokenEarned,
    tokensAfter: save.progression?.tokens ?? 0,
  });

  const effects: MatchSettlementEffects = Object.freeze({
    applied: true,
    skippedReason: null,
    matchId: input.matchId,
    outcome: input.outcome,
    historyOutcome: countsStats ? historyOutcomeFor(input.outcome) : null,
    reason: input.reason,
    round,
    rewardsEligible,
    rewards: freezeArray([...rewards]),
    unlocks: freezeArray([...unlocks]),
    unlockQueue,
    fragmentsEarned: awardedFragments.length,
    poolExhausted,
    bonusRoll,
    firstWin,
    tokenAward,
    countsStats,
    meta: Object.freeze({
      matches_played: save.meta.matches_played,
      wins: save.meta.wins,
    }),
    historyEntry,
  });
  return effects;
}

export function previewMatchSettlement(
  catalog: MetaCatalog,
  save: SaveData,
  input: MatchSettlementInput,
): ApplySettlementResult {
  const nextSave = cloneSaveData(save);
  const effects = applyMatchSettlementToDraft(catalog, nextSave, input);
  return Object.freeze({ save: nextSave, effects });
}

export interface HistoryReadSuccess {
  readonly ok: true;
  readonly entries: readonly MatchHistoryEntry[];
}

export type HistoryReadResult =
  | HistoryReadSuccess
  | {
      readonly ok: false;
      readonly code: "storage_failed" | "corrupt_history";
      readonly message: string;
    };

function isHistoryEntry(value: unknown): value is MatchHistoryEntry {
  if (!isRecord(value)) return false;
  if (typeof value.matchId !== "string" || value.matchId.length === 0) return false;
  if (
    value.outcome !== "win" &&
    value.outcome !== "loss" &&
    value.outcome !== "draw"
  ) {
    return false;
  }
  if (typeof value.reason !== "string" || typeof value.reasonLabel !== "string") {
    return false;
  }
  if (
    typeof value.round !== "number" ||
    !Number.isSafeInteger(value.round) ||
    value.round < 0
  ) {
    return false;
  }
  if (!Array.isArray(value.fragments) || !Array.isArray(value.unlockedTargetIds)) {
    return false;
  }
  if (typeof value.firstWinGranted !== "boolean") return false;
  if (typeof value.poolExhausted !== "boolean") return false;
  if (typeof value.occurredAt !== "string" || typeof value.summary !== "string") {
    return false;
  }
  if (value.wallRatios !== null && !isRecord(value.wallRatios)) return false;
  if (
    typeof value.matchesPlayed !== "number" ||
    !Number.isSafeInteger(value.matchesPlayed) ||
    value.matchesPlayed < 0
  ) {
    return false;
  }
  if (
    typeof value.wins !== "number" ||
    !Number.isSafeInteger(value.wins) ||
    value.wins < 0
  ) {
    return false;
  }
  return true;
}

export function readMatchHistory(platform: Platform): HistoryReadResult {
  const read = platform.storage.getItem(META_HISTORY_STORAGE_KEY);
  if (!read.ok) {
    return Object.freeze({
      ok: false,
      code: "storage_failed",
      message: `history storage read failed: ${read.message}`,
    });
  }
  if (read.value === null) {
    return Object.freeze({ ok: true, entries: freezeArray([]) });
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(read.value);
  } catch {
    return Object.freeze({
      ok: false,
      code: "corrupt_history",
      message: "history payload is not valid JSON",
    });
  }
  if (
    !isRecord(parsed) ||
    parsed.version !== META_HISTORY_VERSION ||
    !Array.isArray(parsed.entries)
  ) {
    return Object.freeze({
      ok: false,
      code: "corrupt_history",
      message: "history payload has invalid shape",
    });
  }
  const entries: MatchHistoryEntry[] = [];
  for (const item of parsed.entries) {
    if (!isHistoryEntry(item)) {
      return Object.freeze({
        ok: false,
        code: "corrupt_history",
        message: "history entry has invalid shape",
      });
    }
    entries.push(item);
  }
  return Object.freeze({ ok: true, entries: freezeArray(entries) });
}

function writeMatchHistory(
  platform: Platform,
  entries: readonly MatchHistoryEntry[],
): { readonly ok: true } | { readonly ok: false; readonly message: string } {
  const payload = JSON.stringify({
    version: META_HISTORY_VERSION,
    entries,
  });
  const written = platform.storage.setItem(META_HISTORY_STORAGE_KEY, payload);
  if (!written.ok) {
    return Object.freeze({
      ok: false,
      message: `history storage write failed: ${written.message}`,
    });
  }
  return Object.freeze({ ok: true });
}

export interface TeachingProgress {
  readonly totalSteps: number;
  readonly completedSteps: readonly number[];
  readonly currentStep: number | null;
  readonly completed: boolean;
  readonly completedCount: number;
  readonly text: string;
}

function normalizeTeachingSteps(steps: readonly number[]): number[] {
  const seen = new Set<number>();
  const result: number[] = [];
  for (const step of steps) {
    if (
      !Number.isSafeInteger(step) ||
      step < 1 ||
      step > TEACHING_TOTAL_STEPS ||
      seen.has(step)
    ) {
      continue;
    }
    seen.add(step);
    result.push(step);
  }
  result.sort((left, right) => left - right);
  return result;
}

export function buildTeachingProgress(save: Pick<SaveData, "teaching">): TeachingProgress {
  const completedSteps = normalizeTeachingSteps(
    save.teaching.completed_steps,
  );
  let currentStep: number | null = null;
  for (let step = 1; step <= TEACHING_TOTAL_STEPS; step += 1) {
    if (!completedSteps.includes(step)) {
      currentStep = step;
      break;
    }
  }
  const completed =
    save.teaching.completed === true &&
    completedSteps.length === TEACHING_TOTAL_STEPS;
  return Object.freeze({
    totalSteps: TEACHING_TOTAL_STEPS,
    completedSteps: freezeArray(completedSteps),
    currentStep: completed ? null : currentStep,
    completed,
    completedCount: completedSteps.length,
    text: `教学 ${completedSteps.length}/${TEACHING_TOTAL_STEPS}`,
  });
}

export type TeachingStepResult =
  | {
      readonly ok: true;
      readonly alreadyCompleted: boolean;
      readonly progress: TeachingProgress;
    }
  | {
      readonly ok: false;
      readonly code: "invalid_step" | "step_out_of_order";
      readonly message: string;
    };

export function applyTeachingStep(
  save: Pick<SaveData, "teaching">,
  step: number,
): TeachingStepResult {
  if (
    !Number.isSafeInteger(step) ||
    step < 1 ||
    step > TEACHING_TOTAL_STEPS
  ) {
    return Object.freeze({
      ok: false,
      code: "invalid_step",
      message: `教学步骤必须在 1-${TEACHING_TOTAL_STEPS} 之间`,
    });
  }
  const progress = buildTeachingProgress(save);
  if (progress.completedSteps.includes(step)) {
    return Object.freeze({
      ok: true,
      alreadyCompleted: true,
      progress,
    });
  }
  if (progress.completed) {
    return Object.freeze({
      ok: true,
      alreadyCompleted: true,
      progress,
    });
  }
  if (progress.currentStep !== step) {
    return Object.freeze({
      ok: false,
      code: "step_out_of_order",
      message: `教学步骤必须按顺序完成：当前应完成第 ${progress.currentStep ?? TEACHING_TOTAL_STEPS} 步`,
    });
  }
  const nextSteps = [...progress.completedSteps, step].sort(
    (left, right) => left - right,
  );
  save.teaching.completed_steps = nextSteps;
  save.teaching.completed = nextSteps.length === TEACHING_TOTAL_STEPS;
  return Object.freeze({
    ok: true,
    alreadyCompleted: false,
    progress: buildTeachingProgress(save),
  });
}

export interface MetaServiceOptions {
  readonly store: SaveStore;
  readonly platform: Platform;
  readonly catalog: MetaCatalog;
}

export interface MetaSettlementResult {
  readonly applied: boolean;
  readonly duplicate: boolean;
  readonly skippedReason: "aborted" | "teaching" | null;
  readonly matchId: string;
  readonly outcome: MetaOutcome | null;
  readonly historyOutcome: MetaHistoryOutcome | null;
  readonly reason: string | null;
  readonly round: number | null;
  readonly rewardsEligible: boolean;
  readonly fragmentsEarned: number;
  readonly tokenAward: { readonly earned: number; readonly tokensAfter: number };
  readonly rewards: readonly DropAward[];
  readonly unlocks: readonly UnlockNotice[];
  readonly unlockQueue: readonly UnlockNotice[];
  readonly poolExhausted: boolean;
  readonly bonusRoll: BonusRollSummary | null;
  readonly firstWin: FirstWinSummary;
  readonly countsStats: boolean;
  readonly meta: { readonly matches_played: number; readonly wins: number };
  readonly fragmentProgress: readonly FragmentProgressItem[];
  readonly historyEntry: MatchHistoryEntry | null;
  readonly historySaved: boolean;
  readonly historyNotice: string | null;
  readonly save: SaveData;
}

export interface MetaStarUpgradeResult extends StarUpgradeApplied {
  readonly save: SaveData;
}

export interface MetaService {
  settleMatch(input: MatchSettlementInput): MetaResult<MetaSettlementResult>;
  getStarUpgradeQuote(
    kind: StarKind,
    id: string,
  ): MetaResult<StarUpgradeQuote>;
  upgradeStar(
    kind: StarKind,
    id: string,
    expectedStar: number,
    confirm: boolean,
  ): MetaResult<MetaStarUpgradeResult>;
  getFragmentProgress(): readonly FragmentProgressItem[];
  getHistory(): readonly MatchHistoryEntry[];
  readHistory(): HistoryReadResult;
  saveLoadoutPreset(
    working: Pick<WorkingLoadout, "slots" | "equipmentByGeneral">,
  ): MetaResult<{ readonly loadout: LoadoutState; readonly validation: LoadoutValidation; readonly save: SaveData }>;
  getLoadoutPreset(): LoadoutState | null;
  createWorkingFromPreset(): WorkingLoadout | null;
  validatePreset(
    working?: Pick<WorkingLoadout, "slots" | "equipmentByGeneral">,
  ): LoadoutValidation | null;
  completeTeachingStep(step: number): MetaResult<{
    readonly progress: TeachingProgress;
    readonly alreadyCompleted: boolean;
    readonly save: SaveData;
  }>;
  getTeachingProgress(): TeachingProgress | null;
  clearAll(confirm: boolean): MetaResult<{
    readonly save: SaveData;
    readonly historyCleared: boolean;
    readonly notice: string | null;
  }>;
}

function mapSaveFailure(failure: SaveFailure): MetaFailure {
  return metaFail(failure.code, failure.message);
}

function emptyFirstWinSummary(catalog: MetaCatalog): FirstWinSummary {
  return Object.freeze({
    applicable: false,
    granted: false,
    skippedPoolEmpty: false,
    rewardCount: catalog.firstWinReward,
  });
}

export function createMetaService(options: MetaServiceOptions): MetaService {
  const { store, platform, catalog } = options;

  const currentSave = (): SaveData | null => {
    const state = store.getState();
    return state === null ? null : state.save;
  };

  const hasStarTarget = (kind: StarKind, id: string): boolean => {
    if (typeof id !== "string" || id.trim().length === 0) return false;
    if (kind === "unit") {
      const unit = catalog.loadout.getUnit(id);
      return unit !== null && unit.enabled;
    }
    const general = catalog.loadout.getGeneral(id);
    return general !== null && general.enabled;
  };

  const rawStarFor = (save: SaveData, kind: StarKind, id: string): number => {
    const stars =
      kind === "unit"
        ? save.progression?.unit_stars
        : save.progression?.general_stars;
    return stars?.[id] ?? 0;
  };

  const starBalanceFor = (
    save: SaveData,
    kind: StarKind,
    id: string,
  ): number => {
    if (kind === "unit") return save.progression?.tokens ?? 0;
    const general = catalog.loadout.getGeneral(id);
    return general ? save.fragments[general.unlockFragmentId] ?? 0 : 0;
  };

  const duplicateResult = (
    input: MatchSettlementInput,
    save: SaveData,
  ): MetaSettlementResult => {
    let historyEntry: MatchHistoryEntry | null = null;
    const history = readMatchHistory(platform);
    if (history.ok) {
      for (const entry of history.entries) {
        if (entry.matchId === input.matchId) {
          historyEntry = entry;
          break;
        }
      }
    }
    return Object.freeze({
      applied: false,
      duplicate: true,
      skippedReason: null,
      matchId: input.matchId,
      outcome: input.outcome,
      historyOutcome: null,
      reason: input.reason,
      round: input.round ?? 1,
      rewardsEligible: false,
      fragmentsEarned: 0,
      tokenAward: Object.freeze({
        earned: 0,
        tokensAfter: save.progression?.tokens ?? 0,
      }),
      rewards: freezeArray([]),
      unlocks: freezeArray([]),
      unlockQueue: freezeArray([]),
      poolExhausted: false,
      bonusRoll: null,
      firstWin: emptyFirstWinSummary(catalog),
      countsStats: false,
      meta: Object.freeze({
        matches_played: save.meta.matches_played,
        wins: save.meta.wins,
      }),
      fragmentProgress: buildFragmentProgress(catalog, save),
      historyEntry,
      historySaved: false,
      historyNotice: null,
      save: cloneSaveData(save),
    });
  };

  const settleMatch = (
    input: MatchSettlementInput,
  ): MetaResult<MetaSettlementResult> => {
    try {
      assertInput(input);
    } catch (error) {
      return metaFail(
        "invalid_input",
        error instanceof Error ? error.message : String(error),
      );
    }
    const state = store.getState();
    if (state === null) {
      return metaFail("not_ready", "save store has not been loaded");
    }
    if (state.settledMatchIds.includes(input.matchId)) {
      return metaOk(duplicateResult(input, state.save));
    }

    const skipsSettlement =
      input.aborted === true ||
      input.outcome === "aborted" ||
      input.kind === "teaching";
    if (skipsSettlement) {
      const peek = previewMatchSettlement(catalog, state.save, input);
      return metaOk(
        Object.freeze({
          applied: false,
          duplicate: false,
          skippedReason: peek.effects.skippedReason,
          matchId: input.matchId,
          outcome: input.outcome,
          historyOutcome: null,
          reason: input.reason,
          round: peek.effects.round,
          rewardsEligible: false,
          fragmentsEarned: 0,
          tokenAward: peek.effects.tokenAward,
          rewards: freezeArray([]),
          unlocks: freezeArray([]),
          unlockQueue: freezeArray([]),
          poolExhausted: false,
          bonusRoll: null,
          firstWin: peek.effects.firstWin,
          countsStats: false,
          meta: peek.effects.meta,
          fragmentProgress: buildFragmentProgress(catalog, state.save),
          historyEntry: null,
          historySaved: false,
          historyNotice: null,
          save: cloneSaveData(state.save),
        }),
      );
    }

    let effects: MatchSettlementEffects | null = null;
    const committed = store.settleMatch(input.matchId, (draft) => {
      effects = applyMatchSettlementToDraft(catalog, draft, input);
    });
    if (!committed.ok) {
      return mapSaveFailure(committed);
    }
    if (committed.value.duplicate) {
      return metaOk(duplicateResult(input, committed.value.save));
    }
    if (effects === null) {
      return metaFail("invalid_input", "settlement produced no effects");
    }
    const settledEffects = effects as MatchSettlementEffects;

    let historySaved = false;
    let historyNotice: string | null = null;
    if (settledEffects.historyEntry !== null) {
      const existing = readMatchHistory(platform);
      if (!existing.ok) {
        historyNotice = existing.message;
      } else {
        const filtered = existing.entries.filter(
          (entry) => entry.matchId !== input.matchId,
        );
        const nextEntries = [settledEffects.historyEntry, ...filtered];
        const written = writeMatchHistory(platform, nextEntries);
        if (written.ok) {
          historySaved = true;
        } else {
          historyNotice = written.message;
        }
      }
    }

    return metaOk(
      Object.freeze({
        applied: true,
        duplicate: false,
        skippedReason: null,
        matchId: input.matchId,
        outcome: input.outcome,
        historyOutcome: settledEffects.historyOutcome,
        reason: input.reason,
        round: settledEffects.round,
        rewardsEligible: settledEffects.rewardsEligible,
        fragmentsEarned: settledEffects.fragmentsEarned,
        tokenAward: settledEffects.tokenAward,
        rewards: settledEffects.rewards,
        unlocks: settledEffects.unlocks,
        unlockQueue: settledEffects.unlockQueue,
        poolExhausted: settledEffects.poolExhausted,
        bonusRoll: settledEffects.bonusRoll,
        firstWin: settledEffects.firstWin,
        countsStats: settledEffects.countsStats,
        meta: settledEffects.meta,
        fragmentProgress: buildFragmentProgress(catalog, committed.value.save),
        historyEntry: settledEffects.historyEntry,
        historySaved,
        historyNotice,
        save: committed.value.save,
      }),
    );
  };

  return {
    settleMatch,
    getStarUpgradeQuote(kind, id) {
      const state = store.getState();
      if (state === null) {
        return metaFail("not_ready", "save store has not been loaded");
      }
      if (kind !== "unit" && kind !== "general") {
        return metaFail("invalid_target", "配置未就绪");
      }
      if (!hasStarTarget(kind, id)) {
        return metaFail("invalid_target", "配置未就绪");
      }
      return metaOk(
        buildStarUpgradeQuote(
          catalog.progression,
          kind,
          id,
          rawStarFor(state.save, kind, id),
          starBalanceFor(state.save, kind, id),
        ),
      );
    },
    upgradeStar(kind, id, expectedStar, confirm) {
      if (confirm !== true) {
        return metaFail("confirmation_required", "升星需要二次确认");
      }
      const state = store.getState();
      if (state === null) {
        return metaFail("not_ready", "save store has not been loaded");
      }
      if (kind !== "unit" && kind !== "general") {
        return metaFail("invalid_target", "配置未就绪");
      }
      if (!hasStarTarget(kind, id)) {
        return metaFail("invalid_target", "配置未就绪");
      }
      const currentStar = rawStarFor(state.save, kind, id);
      const quote = buildStarUpgradeQuote(
        catalog.progression,
        kind,
        id,
        currentStar,
        starBalanceFor(state.save, kind, id),
      );
      if (quote.status === "config_not_ready") {
        return metaFail("config_not_ready", "配置未就绪");
      }
      if (quote.status === "invalid_star") {
        return metaFail("invalid_star", "星级数据非法");
      }
      if (!Number.isSafeInteger(expectedStar) || expectedStar !== currentStar) {
        return metaFail("stale_star", "星级已变化，请重新确认");
      }
      if (quote.status === "max_star") {
        return metaFail("max_star", "已满星");
      }
      if (
        quote.status === "insufficient_tokens" ||
        quote.status === "insufficient_fragments"
      ) {
        return metaFail(quote.status, starUpgradeStatusText(quote));
      }
      let rejected: StarUpgradeFailure | null = null;
      let applied: StarUpgradeApplied | null = null;
      const updated = store.update((draft) => {
        const result = applyStarUpgradeToDraft(
          catalog.progression,
          draft,
          kind,
          id,
          expectedStar,
          true,
        );
        if (!result.ok) {
          rejected = result;
          throw new Error(result.message);
        }
        applied = result;
      });
      if (!updated.ok) {
        if (rejected !== null) {
          const failure = rejected as StarUpgradeFailure;
          return metaFail(failure.code, failure.message);
        }
        return mapSaveFailure(updated);
      }
      if (applied === null) {
        return metaFail("invalid_input", "升星未产生变更");
      }
      const value = applied as StarUpgradeApplied;
      return metaOk(
        Object.freeze({
          ...value,
          save: updated.value.save,
        }),
      );
    },
    getFragmentProgress(): readonly FragmentProgressItem[] {
      const save = currentSave();
      if (save === null) return freezeArray([]);
      return buildFragmentProgress(catalog, save);
    },
    getHistory(): readonly MatchHistoryEntry[] {
      const result = readMatchHistory(platform);
      return result.ok ? result.entries : freezeArray([]);
    },
    readHistory(): HistoryReadResult {
      return readMatchHistory(platform);
    },
    saveLoadoutPreset(working) {
      const state = store.getState();
      if (state === null) {
        return metaFail("not_ready", "save store has not been loaded");
      }
      let nextLoadout: LoadoutState;
      try {
        nextLoadout = buildLoadoutState(catalog.loadout, working);
      } catch (error) {
        return metaFail(
          "invalid_input",
          error instanceof Error ? error.message : String(error),
        );
      }
      const updated = store.update((draft) => {
        draft.loadout = {
          selected_generals: [...nextLoadout.selected_generals],
          equipment_by_general: JSON.parse(
            JSON.stringify(nextLoadout.equipment_by_general),
          ) as LoadoutState["equipment_by_general"],
          unit_pool: [...nextLoadout.unit_pool],
        };
      });
      if (!updated.ok) {
        return mapSaveFailure(updated);
      }
      const saved = updated.value.save;
      const validation = validateLoadout(
        catalog.loadout,
        saved,
        {
          selected_generals: saved.loadout.selected_generals,
          equipment_by_general: saved.loadout.equipment_by_general,
          unit_pool: saved.loadout.unit_pool,
        },
      );
      return metaOk(
        Object.freeze({
          loadout: Object.freeze({
            selected_generals: [...saved.loadout.selected_generals],
            equipment_by_general: JSON.parse(
              JSON.stringify(saved.loadout.equipment_by_general),
            ) as LoadoutState["equipment_by_general"],
            unit_pool: [...saved.loadout.unit_pool],
          }),
          validation,
          save: saved,
        }),
      );
    },
    getLoadoutPreset(): LoadoutState | null {
      const save = currentSave();
      if (save === null) return null;
      return {
        selected_generals: [...save.loadout.selected_generals],
        equipment_by_general: JSON.parse(
          JSON.stringify(save.loadout.equipment_by_general),
        ) as LoadoutState["equipment_by_general"],
        unit_pool: [...save.loadout.unit_pool],
      };
    },
    createWorkingFromPreset(): WorkingLoadout | null {
      const save = currentSave();
      if (save === null) return null;
      return createWorkingLoadout(catalog.loadout, save);
    },
    validatePreset(working) {
      const save = currentSave();
      if (save === null) return null;
      if (working !== undefined) {
        const loadout = buildLoadoutState(catalog.loadout, working);
        return validateLoadout(catalog.loadout, save, loadout);
      }
      const loadout = save.loadout ?? createDefaultLoadout(catalog.loadout, save.unlocked);
      return validateLoadout(catalog.loadout, save, loadout);
    },
    completeTeachingStep(step) {
      if (
        typeof step !== "number" ||
        !Number.isSafeInteger(step) ||
        step < 1 ||
        step > TEACHING_TOTAL_STEPS
      ) {
        return metaFail(
          "invalid_step",
          `教学步骤必须在 1-${TEACHING_TOTAL_STEPS} 之间`,
        );
      }
      const state = store.getState();
      if (state === null) {
        return metaFail("not_ready", "save store has not been loaded");
      }
      const before = buildTeachingProgress(state.save);
      if (before.completed || before.completedSteps.includes(step)) {
        return metaOk(
          Object.freeze({
            progress: before,
            alreadyCompleted: true,
            save: state.save,
          }),
        );
      }
      if (before.currentStep !== step) {
        return metaFail(
          "step_out_of_order",
          `教学步骤必须按顺序完成：当前应完成第 ${before.currentStep ?? TEACHING_TOTAL_STEPS} 步`,
        );
      }
      let progress = before;
      const updated = store.update((draft) => {
        const result = applyTeachingStep(draft, step);
        if (!result.ok) {
          throw new Error(result.message);
        }
        progress = result.progress;
      });
      if (!updated.ok) {
        if (
          updated.code === "invalid_mutation" &&
          /教学步骤/.test(updated.message)
        ) {
          return metaFail("step_out_of_order", updated.message);
        }
        return mapSaveFailure(updated);
      }
      return metaOk(
        Object.freeze({
          progress,
          alreadyCompleted: false,
          save: updated.value.save,
        }),
      );
    },
    getTeachingProgress(): TeachingProgress | null {
      const save = currentSave();
      return save === null ? null : buildTeachingProgress(save);
    },
    clearAll(confirm) {
      if (confirm !== true) {
        return metaFail(
          "confirmation_required",
          "清除本地存档需要二次确认",
        );
      }
      const state = store.getState();
      if (state === null) {
        return metaFail("not_ready", "save store has not been loaded");
      }
      const cleared = store.clear(true);
      if (!cleared.ok) {
        return mapSaveFailure(cleared);
      }
      const removed = platform.storage.removeItem(META_HISTORY_STORAGE_KEY);
      return metaOk(
        Object.freeze({
          save: cleared.value.save,
          historyCleared: removed.ok,
          notice: removed.ok
            ? null
            : `已清档，但战绩记录清除失败：${removed.message}`,
        }),
      );
    },
  };
}

export type MatchResultLike = {
  readonly outcome: MetaOutcome;
  readonly reason: string;
  readonly round: number;
  readonly rewardsEligible: boolean;
  readonly countsStats: boolean;
  readonly writesFirstWin: boolean;
  readonly aborted: boolean;
  readonly abortReason?: string | null;
};

export interface MatchResultSettlementOptions {
  readonly occurredAt?: string;
  readonly wallRatios?: WallRatios | null;
  readonly kind?: "normal" | "teaching";
  readonly matchSeed?: number;
  readonly stream?: Xorshift32Stream;
}

export function settlementInputFromMatchResult(
  matchId: string,
  result: MatchResultLike,
  options: MatchResultSettlementOptions = {},
): MatchSettlementInput {
  return {
    matchId,
    outcome: result.outcome,
    reason: result.reason,
    round: result.round,
    rewardsEligible: result.rewardsEligible,
    countsStats: result.countsStats,
    writesFirstWin: result.writesFirstWin,
    aborted: result.aborted,
    abortReason: result.abortReason ?? null,
    kind: options.kind ?? "normal",
    occurredAt: options.occurredAt,
    wallRatios: options.wallRatios ?? null,
    matchSeed: options.matchSeed,
    stream: options.stream,
  };
}

export function createDropsStream(matchSeed: number): Xorshift32Stream {
  return new Xorshift32Stream(deriveStreamSeed(matchSeed, "drops"));
}

export type { LoadoutValidation };
