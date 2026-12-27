import {
  META_UNLOCK_ACK_LABEL,
  META_UNLOCK_SKIP_LABEL,
  acknowledgeUnlock,
  skipUnlockQueue,
} from "../meta/index.ts";
import type {
  MatchResultLike,
  MetaSettlementResult,
  UnlockNotice,
  WallRatios,
} from "../meta/index.ts";

export const RESULT_SCREEN_ID = "SCR-09" as const;
export const RESULT_PAGE_ID = "SCR-09" as const;
export const RESULT_SCREEN_RAW_ID = "SCR09" as const;
export const RESULT_STATE_IDS = Object.freeze({
  win: "SCR09-S01",
  loseDraw: "SCR09-S02",
  abort: "SCR09-S03",
  bonusNote: "SCR09-S04",
  replay: "SCR09-S05",
  detail: "SCR09-S06",
} as const);

export type ResultStateId =
  (typeof RESULT_STATE_IDS)[keyof typeof RESULT_STATE_IDS];

export const RESULT_TITLES = Object.freeze({
  win: "胜利",
  loss: "战败",
  draw: "平局",
  abort: "离局",
} as const);

export const RESULT_PRIMARY_LABELS = Object.freeze({
  replay: "再来一局",
  home: "返回主界面",
} as const);

export const RESULT_UNLOCK_LINK_LABEL = "查看新解锁 ›";
export const RESULT_UNLOCK_LINK_EMPTY_LABEL = "查看新解锁";
export const RESULT_DETAIL_OPEN_LABEL = "查看详细数据 ›";
export const RESULT_DETAIL_CLOSE_LABEL = "收起详细数据 ›";
export const RESULT_DETAIL_HINT = "伤害 / 承伤 / 拆墙贡献";
export const RESULT_DETAIL_EMPTY_TEXT = "暂无详细数据";
export const RESULT_WALL_HEADING = "城墙余量";
export const RESULT_PLAYER_WALL_LABEL = "己";
export const RESULT_ENEMY_WALL_LABEL = "敌";
export const RESULT_WALL_MISSING_TEXT = "城墙余量未记录";
export const RESULT_REWARD_HEADING_WIN = "获得碎片";
export const RESULT_REWARD_HEADING_NONE = "结果说明";
export const RESULT_REWARD_HEADING_ABORT = "离局说明";
export const RESULT_REWARD_BONUS_SHORT = "奖励含随机加成";
export const RESULT_REWARD_BONUS_FULL = "基础掉落 + 额外概率，不代表固定掉率";
export const RESULT_FIRST_WIN_LABEL = "首胜额外 +1";
export const RESULT_FIRST_WIN_POOL_EMPTY_LABEL = "首胜保底池空跳过";
export const RESULT_POOL_EMPTY_TEXT = "池空跳过碎片";
export const RESULT_NO_REWARD_TEXT = "本局无碎片奖励";
export const RESULT_TOKEN_EARNED_PREFIX = "兵符";
export const RESULT_TOKEN_BALANCE_PREFIX = "当前余额";
export const RESULT_ABORT_NO_REWARD_TEXT = "中途退出、无奖励、不计战绩";
export const RESULT_ABORT_KEEP_TEXT = "掉局不掉碎片、不清养成";
export const RESULT_SETTLEMENT_FAILED_TEXT = "奖励结算未完成";
export const RESULT_MISSING_MATCH_ID_TEXT = "缺少对局标识，无法结算奖励";
export const RESULT_DUPLICATE_NOTE = "本局奖励已结算，不重复发放";
export const RESULT_UNLOCK_DIALOG_TITLE = "新解锁";
export const RESULT_UNLOCK_REMAINING_PREFIX = "剩余解锁";
export const RESULT_UNLOCK_CLOSE_LABEL = "关闭";
export const RESULT_UNLOCK_DEX_LABEL = "前往图鉴";
export const RESULT_UNLOCK_ACK_LABEL = META_UNLOCK_ACK_LABEL;
export const RESULT_UNLOCK_SKIP_LABEL = META_UNLOCK_SKIP_LABEL;
export const RESULT_UNLOCK_EXPIRED_TEXT = "解锁队列已处理完毕";

export const RESULT_DEFAULT_WALL_MAX_HP = 5000 as const;

export const RESULT_REASON_LABELS = Object.freeze({
  wall_broken_win: "拆墙胜利",
  wall_broken_loss: "城墙被破",
  wall_broken_other: "破墙",
  double_wall: "双方城墙同破判平",
  ratio_draw: "末轮比例相同判平",
  tick_limit: "回合上限",
  quit: "主动离局",
  process_killed: "进程终止",
  exception: "异常退出",
} as const);

export interface ResultWallSideInput {
  readonly hp: number;
  readonly maxHp: number;
}

export interface ResultWallsInput {
  readonly player: ResultWallSideInput;
  readonly enemy: ResultWallSideInput;
}

export interface ResultWallView {
  readonly side: "player" | "enemy";
  readonly label: string;
  readonly hp: number;
  readonly maxHp: number;
  readonly ratio: number;
  readonly hpText: string;
  readonly percentText: string;
  readonly ratioText: string;
}

export interface ResultRewardRowView {
  readonly fragmentId: string;
  readonly glyph: string;
  readonly name: string;
  readonly targetType: "general" | "weapon" | "armor" | null;
  readonly targetTypeLabel: string;
  readonly count: number;
  readonly countText: string;
  readonly current: number;
  readonly threshold: number;
  readonly shown: number;
  readonly progress: number;
  readonly progressText: string;
  readonly state: "locked" | "unlockable" | "owned";
  readonly stateText: string;
  readonly unlocked: boolean;
}

export interface ResultDetailRowView {
  readonly key: "damageDealt" | "damageTaken" | "formationsFormed" | "wallContribution";
  readonly label: string;
  readonly value: number | null;
  readonly valueText: string;
}

export interface ResultDetailSource {
  readonly damageDealt?: number;
  readonly damageTaken?: number;
  readonly formationsFormed?: number;
  readonly wallContribution?: number;
  readonly shieldAbsorbed?: number;
  readonly generalSummoned?: boolean;
}

export interface ResultUnlockView extends UnlockNotice {
  readonly name: string;
  readonly message: string;
}

export interface ResultBuildInput {
  readonly result: MatchResultLike;
  readonly settlement?: MetaSettlementResult | null;
  readonly settlementError?: string | null;
  readonly wallRatios?: WallRatios | null;
  readonly walls?: ResultWallsInput | null;
  readonly wallMaxHp?: number;
  readonly keyFormations?: readonly string[];
  readonly details?: ResultDetailSource | null;
}

export interface ResultView {
  readonly screenId: typeof RESULT_SCREEN_ID;
  readonly pageId: typeof RESULT_PAGE_ID;
  readonly stateId: ResultStateId;
  readonly outcome: MatchResultLike["outcome"];
  readonly outcomeLabel: "win" | "loss" | "draw" | "abort";
  readonly title: string;
  readonly reason: string;
  readonly reasonLabel: string;
  readonly round: number;
  readonly chipText: string;
  readonly hasWalls: boolean;
  readonly walls: readonly ResultWallView[];
  readonly keyFormationsText: string | null;
  readonly rewardVisible: boolean;
  readonly rewardHeading: string;
  readonly rewardRows: readonly ResultRewardRowView[];
  readonly rewardEmptyText: string | null;
  readonly bonusNote: string;
  readonly bonusFullText: string;
  readonly firstWinGranted: boolean;
  readonly firstWinChipText: string | null;
  readonly firstWinPoolEmpty: boolean;
  readonly firstWinPoolEmptyText: string | null;
  readonly poolExhausted: boolean;
  readonly poolExhaustedText: string | null;
  readonly duplicate: boolean;
  readonly duplicateText: string | null;
  readonly settlementApplied: boolean;
  readonly fragmentsEarned: number;
  readonly tokenAwardVisible: boolean;
  readonly tokenEarned: number;
  readonly tokenBalance: number;
  readonly tokenAwardText: string | null;
  readonly tokenBalanceText: string | null;
  readonly noRewardText: string | null;
  readonly abortKeepText: string | null;
  readonly unlockQueue: readonly ResultUnlockView[];
  readonly hasUnlocks: boolean;
  readonly failureLines: readonly string[];
  readonly detailRows: readonly ResultDetailRowView[];
  readonly hasDetails: boolean;
  readonly detailEmptyText: string;
  readonly replayLabel: string;
  readonly homeLabel: string;
  readonly unlockLinkLabel: string;
  readonly detailOpenLabel: string;
  readonly detailCloseLabel: string;
  readonly detailHint: string;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function toNonNegativeInteger(value: unknown): number | null {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < 0
  ) {
    return null;
  }
  return Math.floor(value);
}

function toOneDecimal(ratio: number): string {
  const percent = Math.max(0, Math.min(1, ratio)) * 100;
  return `${percent.toFixed(1)}%`;
}

export function normalizeResultWalls(
  input: Pick<ResultBuildInput, "walls" | "wallRatios" | "wallMaxHp">,
): ResultWallsInput | null {
  if (input.walls !== undefined && input.walls !== null) {
    const playerHp = isFiniteNumber(input.walls.player.hp)
      ? Math.max(0, input.walls.player.hp)
      : 0;
    const playerMax =
      isFiniteNumber(input.walls.player.maxHp) && input.walls.player.maxHp > 0
        ? input.walls.player.maxHp
        : Math.max(1, playerHp);
    const enemyHp = isFiniteNumber(input.walls.enemy.hp)
      ? Math.max(0, input.walls.enemy.hp)
      : 0;
    const enemyMax =
      isFiniteNumber(input.walls.enemy.maxHp) && input.walls.enemy.maxHp > 0
        ? input.walls.enemy.maxHp
        : Math.max(1, enemyHp);
    return Object.freeze({
      player: Object.freeze({ hp: playerHp, maxHp: playerMax }),
      enemy: Object.freeze({ hp: enemyHp, maxHp: enemyMax }),
    });
  }
  if (input.wallRatios === undefined || input.wallRatios === null) {
    return null;
  }
  if (
    !isFiniteNumber(input.wallRatios.player) ||
    !isFiniteNumber(input.wallRatios.enemy)
  ) {
    return null;
  }
  const maxHp =
    isFiniteNumber(input.wallMaxHp) && input.wallMaxHp > 0
      ? input.wallMaxHp
      : RESULT_DEFAULT_WALL_MAX_HP;
  return Object.freeze({
    player: Object.freeze({
      hp: Math.max(0, input.wallRatios.player),
      maxHp,
    }),
    enemy: Object.freeze({
      hp: Math.max(0, input.wallRatios.enemy),
      maxHp,
    }),
  });
}

function toWallView(
  side: "player" | "enemy",
  wall: ResultWallSideInput,
): ResultWallView {
  const maxHp = Math.max(1, wall.maxHp);
  const hp = Math.max(0, wall.hp);
  const ratio = Math.max(0, Math.min(1, hp / maxHp));
  return Object.freeze({
    side,
    label:
      side === "player"
        ? RESULT_PLAYER_WALL_LABEL
        : RESULT_ENEMY_WALL_LABEL,
    hp,
    maxHp,
    ratio,
    hpText: String(Math.round(hp)),
    percentText: `${Math.round(ratio * 100)}%`,
    ratioText: toOneDecimal(ratio),
  });
}

export function resolveResultOutcomeLabel(
  outcome: MatchResultLike["outcome"],
): "win" | "loss" | "draw" | "abort" {
  if (outcome === "player_win") return "win";
  if (outcome === "ai_win") return "loss";
  if (outcome === "draw") return "draw";
  return "abort";
}

export function resolveResultStateId(
  outcome: MatchResultLike["outcome"],
): ResultStateId {
  const label = resolveResultOutcomeLabel(outcome);
  if (label === "win") return RESULT_STATE_IDS.win;
  if (label === "abort") return RESULT_STATE_IDS.abort;
  return RESULT_STATE_IDS.loseDraw;
}

export function resolveResultTitle(
  outcome: MatchResultLike["outcome"],
): string {
  const label = resolveResultOutcomeLabel(outcome);
  if (label === "win") return RESULT_TITLES.win;
  if (label === "loss") return RESULT_TITLES.loss;
  if (label === "draw") return RESULT_TITLES.draw;
  return RESULT_TITLES.abort;
}

export interface ResultReasonOptions {
  readonly walls?: ResultWallsInput | null;
}

export function buildResultReasonLabel(
  result: Pick<MatchResultLike, "outcome" | "reason">,
  options: ResultReasonOptions = {},
): string {
  const walls = options.walls ?? null;
  const ratioText = walls
    ? `${toOneDecimal(walls.player.hp / Math.max(1, walls.player.maxHp))} vs ${toOneDecimal(
        walls.enemy.hp / Math.max(1, walls.enemy.maxHp),
      )}`
    : null;
  switch (result.reason) {
    case "wall_broken":
      if (result.outcome === "player_win") return RESULT_REASON_LABELS.wall_broken_win;
      if (result.outcome === "ai_win") return RESULT_REASON_LABELS.wall_broken_loss;
      return RESULT_REASON_LABELS.wall_broken_other;
    case "double_wall":
      return RESULT_REASON_LABELS.double_wall;
    case "final_ratio": {
      const prefix =
        result.outcome === "player_win"
          ? "末轮比例胜"
          : result.outcome === "ai_win"
            ? "末轮比例负"
            : "末轮比例平";
      return ratioText === null
        ? prefix
        : `${prefix}（${ratioText}）`;
    }
    case "ratio_draw":
      return ratioText === null
        ? RESULT_REASON_LABELS.ratio_draw
        : `末轮比例相同判平（${ratioText}）`;
    case "tick_limit":
      return RESULT_REASON_LABELS.tick_limit;
    case "quit":
      return RESULT_REASON_LABELS.quit;
    case "process_killed":
      return RESULT_REASON_LABELS.process_killed;
    case "exception":
      return RESULT_REASON_LABELS.exception;
    default:
      return result.reason;
  }
}

function rewardStateText(
  state: ResultRewardRowView["state"],
  remaining: number,
): string {
  if (state === "owned") return "已解锁";
  if (state === "unlockable") return "可解锁";
  if (remaining <= 0) return "可解锁";
  return `距解锁还差 ${remaining} 片`;
}

function targetTypeLabel(
  targetType: "general" | "weapon" | "armor" | null,
): string {
  if (targetType === "general") return "武将";
  if (targetType === "weapon") return "武器";
  if (targetType === "armor") return "盔甲";
  return "";
}

export function buildRewardRows(
  settlement: MetaSettlementResult | null | undefined,
): readonly ResultRewardRowView[] {
  if (!settlement || settlement.duplicate || !settlement.applied) {
    return Object.freeze([]);
  }
  interface Accumulator {
    fragmentId: string;
    name: string;
    targetType: "general" | "weapon" | "armor" | null;
    count: number;
    fragmentsAfter: number;
    threshold: number;
    unlocked: boolean;
  }
  const byFragment = new Map<string, Accumulator>();
  for (const award of settlement.rewards) {
    if (award.skipped || award.fragmentId === null) continue;
    const existing = byFragment.get(award.fragmentId);
    if (existing) {
      existing.count += 1;
      existing.fragmentsAfter = award.fragmentsAfter;
      existing.threshold = award.threshold;
      existing.unlocked = existing.unlocked || award.unlocked;
    } else {
      byFragment.set(award.fragmentId, {
        fragmentId: award.fragmentId,
        name: award.name,
        targetType: award.targetType,
        count: 1,
        fragmentsAfter: award.fragmentsAfter,
        threshold: award.threshold,
        unlocked: award.unlocked,
      });
    }
  }
  const progressById = new Map(
    settlement.fragmentProgress.map((item) => [item.fragmentId, item] as const),
  );
  const rows: ResultRewardRowView[] = [];
  for (const item of byFragment.values()) {
    const progress = progressById.get(item.fragmentId);
    const current = progress ? Math.max(progress.current, item.fragmentsAfter) : item.fragmentsAfter;
    const threshold = item.threshold;
    const unlocked = item.unlocked || progress?.unlocked === true;
    const shown = threshold > 0 ? Math.min(current, threshold) : current;
    const most = threshold > 0
      ? Math.max(0, Math.min(1, current / threshold))
      : unlocked
        ? 1
        : 0;
    const state: ResultRewardRowView["state"] = unlocked
      ? "owned"
      : threshold > 0 && current >= threshold
        ? "unlockable"
        : "locked";
    const remaining = threshold > 0 ? Math.max(0, threshold - current) : 0;
    const glyph = Array.from(item.name)[0] ?? "?";
    rows.push(
      Object.freeze({
        fragmentId: item.fragmentId,
        glyph,
        name: item.name,
        targetType: item.targetType,
        targetTypeLabel: targetTypeLabel(item.targetType),
        count: item.count,
        countText: `×${item.count}`,
        current,
        threshold,
        shown,
        progress: most,
        progressText: threshold > 0 ? `${shown}/${threshold}` : `${current}`,
        state,
        stateText: rewardStateText(state, remaining),
        unlocked,
      }),
    );
  }
  return Object.freeze(rows);
}

export function buildResultDetailRows(
  details: ResultDetailSource | null | undefined,
): readonly ResultDetailRowView[] {
  if (details === undefined || details === null) {
    return Object.freeze([]);
  }
  const rows: ResultDetailRowView[] = [];
  const push = (
    key: ResultDetailRowView["key"],
    label: string,
    value: unknown,
    suffix = "",
  ): void => {
    if (value === undefined) return;
    const numeric = toNonNegativeInteger(value);
    if (numeric === null) return;
    rows.push(
      Object.freeze({
        key,
        label,
        value: numeric,
        valueText: `${numeric}${suffix}`,
      }),
    );
  };
  push("damageDealt", "伤害", details.damageDealt);
  push("damageTaken", "承伤", details.damageTaken);
  push("formationsFormed", "成阵", details.formationsFormed, " 次");
  push("wallContribution", "拆墙贡献", details.wallContribution);
  return Object.freeze(rows);
}

function buildFailureLines(
  result: MatchResultLike,
  walls: ResultWallsInput | null,
  details: ResultDetailSource | null | undefined,
): readonly string[] {
  const label = resolveResultOutcomeLabel(result.outcome);
  const lines: string[] = [];
  if (label === "abort" || label === "win") {
    return Object.freeze(lines);
  }
  const playerRatio = walls
    ? toOneDecimal(walls.player.hp / Math.max(1, walls.player.maxHp))
    : null;
  const enemyRatio = walls
    ? toOneDecimal(walls.enemy.hp / Math.max(1, walls.enemy.maxHp))
    : null;
  const ratioText =
    playerRatio !== null && enemyRatio !== null
      ? `（己方 ${playerRatio} vs 敌方 ${enemyRatio}）`
      : "";
  if (result.reason === "wall_broken") {
    lines.push("己方城墙被破");
  } else if (result.reason === "final_ratio") {
    const behind =
      walls !== null &&
      walls.player.hp / Math.max(1, walls.player.maxHp) <
        walls.enemy.hp / Math.max(1, walls.enemy.maxHp);
    if (label === "loss" || behind) {
      lines.push(`未破墙且城墙余量比例落后${ratioText}`);
    } else {
      lines.push(`末轮城墙余量比例未领先${ratioText}`);
    }
  } else if (result.reason === "double_wall") {
    lines.push("双方城墙同破判平");
  } else if (result.reason === "ratio_draw") {
    lines.push(`末轮城墙余量比例相同判平${ratioText}`);
  } else if (result.reason === "tick_limit") {
    lines.push("回合上限时未攻破敌墙");
  } else if (result.reason === "process_killed") {
    lines.push("进程终止，本局无奖励");
  } else if (result.reason === "exception") {
    lines.push("异常退出，本局无奖励");
  }
  if (details?.formationsFormed === 0) {
    lines.push("关键阵法未兑现：本局未形成有效阵法");
  }
  if (isFiniteNumber(details?.shieldAbsorbed) && details.shieldAbsorbed > 0) {
    lines.push("敌墙护盾抵消了部分攻城伤害");
  }
  if (lines.length === 0) {
    lines.push(
      label === "draw"
        ? "本局未分出胜负"
        : "未能攻破敌墙",
    );
  }
  return Object.freeze(lines);
}

function normalizeUnlockQueue(
  settlement: MetaSettlementResult | null | undefined,
): readonly ResultUnlockView[] {
  if (!settlement || settlement.duplicate) return Object.freeze([]);
  return Object.freeze(
    settlement.unlockQueue.map((notice) =>
      Object.freeze({
        ...notice,
      }),
    ),
  );
}

export function buildResultView(input: ResultBuildInput): ResultView {
  const result = input.result;
  const label = resolveResultOutcomeLabel(result.outcome);
  const normalizedWalls = normalizeResultWalls(input);
  const walls = normalizedWalls
    ? Object.freeze([
        toWallView("player", normalizedWalls.player),
        toWallView("enemy", normalizedWalls.enemy),
      ])
    : Object.freeze([]);
  const reasonLabel = buildResultReasonLabel(result, {
    walls: normalizedWalls,
  });
  const round = Number.isSafeInteger(result.round) && result.round > 0
    ? result.round
    : Math.max(1, Math.floor(result.round || 1));
  const settlement = input.settlement ?? null;
  const settlementFailed =
    typeof input.settlementError === "string" &&
    input.settlementError.length > 0;
  const rewardVisible =
    label === "win" &&
    result.rewardsEligible !== false &&
    !result.aborted;
  const duplicate = settlement?.duplicate === true;
  const settlementApplied = settlement?.applied === true && !duplicate;
  const pendingTokenAward = settlement?.tokenAward;
  const tokenAwardVisible =
    settlement !== null &&
    settlementApplied &&
    !settlementFailed &&
    settlement.skippedReason === null &&
    result.aborted !== true &&
    result.outcome !== "aborted" &&
    typeof pendingTokenAward?.earned === "number" &&
    Number.isSafeInteger(pendingTokenAward.earned) &&
    pendingTokenAward.earned >= 0 &&
    typeof pendingTokenAward?.tokensAfter === "number" &&
    Number.isSafeInteger(pendingTokenAward.tokensAfter) &&
    pendingTokenAward.tokensAfter >= 0;
  const tokenEarned = tokenAwardVisible ? pendingTokenAward.earned : 0;
  const tokenBalance = tokenAwardVisible ? pendingTokenAward.tokensAfter : 0;
  const tokenAwardText = tokenAwardVisible
    ? `${RESULT_TOKEN_EARNED_PREFIX} +${tokenEarned}`
    : null;
  const tokenBalanceText = tokenAwardVisible
    ? `${RESULT_TOKEN_BALANCE_PREFIX} ${tokenBalance}`
    : null;
  const rewardRows =
    rewardVisible && settlement !== null
      ? buildRewardRows(settlement)
      : Object.freeze([]);
  const fragmentsEarned =
    settlement !== null && !duplicate ? settlement.fragmentsEarned : 0;
  const firstWinGranted =
    rewardVisible &&
    settlement !== null &&
    !duplicate &&
    settlement.firstWin.granted === true;
  const firstWinApplicable =
    rewardVisible &&
    settlement !== null &&
    !duplicate &&
    settlement.firstWin.applicable === true;
  const firstWinPoolEmpty =
    firstWinApplicable &&
    settlement.firstWin.granted !== true &&
    settlement.firstWin.skippedPoolEmpty === true;
  const poolExhausted =
    rewardVisible &&
    settlement !== null &&
    !duplicate &&
    settlement.poolExhausted === true;
  const unlockQueue = normalizeUnlockQueue(settlement);
  const detailRows = buildResultDetailRows(input.details);
  const failureLines = buildFailureLines(
    result,
    normalizedWalls,
    input.details,
  );
  let rewardEmptyText: string | null = null;
  if (rewardVisible) {
    if (duplicate) {
      rewardEmptyText = RESULT_DUPLICATE_NOTE;
    } else if (settlementFailed) {
      rewardEmptyText = `${RESULT_SETTLEMENT_FAILED_TEXT}：${input.settlementError ?? ""}`.trim();
    } else if (settlement === null) {
      rewardEmptyText = RESULT_SETTLEMENT_FAILED_TEXT;
    } else if (rewardRows.length === 0) {
      rewardEmptyText = poolExhausted
        ? RESULT_POOL_EMPTY_TEXT
        : "本局无新碎片";
    }
  }
  const keyFormationsText =
    input.keyFormations && input.keyFormations.length > 0
      ? input.keyFormations.join("、")
      : input.details?.formationsFormed !== undefined
        ? input.details.formationsFormed === 0
          ? "无"
          : `${input.details.formationsFormed} 次`
        : null;
  const noRewardText = rewardVisible
    ? null
    : label === "abort"
      ? RESULT_ABORT_NO_REWARD_TEXT
      : RESULT_NO_REWARD_TEXT;
  const abortKeepText =
    label === "abort" ? RESULT_ABORT_KEEP_TEXT : null;
  const duplicateText =
    duplicate ? RESULT_DUPLICATE_NOTE : null;

  return Object.freeze({
    screenId: RESULT_SCREEN_ID,
    pageId: RESULT_PAGE_ID,
    stateId: resolveResultStateId(result.outcome),
    outcome: result.outcome,
    outcomeLabel: label,
    title: resolveResultTitle(result.outcome),
    reason: result.reason,
    reasonLabel,
    round,
    chipText: `${reasonLabel} · 第 ${round} 回合`,
    hasWalls: normalizedWalls !== null,
    walls,
    keyFormationsText,
    rewardVisible,
    rewardHeading: rewardVisible
      ? RESULT_REWARD_HEADING_WIN
      : label === "abort"
        ? RESULT_REWARD_HEADING_ABORT
        : RESULT_REWARD_HEADING_NONE,
    rewardRows,
    rewardEmptyText,
    bonusNote: RESULT_REWARD_BONUS_SHORT,
    bonusFullText: RESULT_REWARD_BONUS_FULL,
    firstWinGranted,
    firstWinChipText: firstWinGranted ? RESULT_FIRST_WIN_LABEL : null,
    firstWinPoolEmpty,
    firstWinPoolEmptyText: firstWinPoolEmpty
      ? RESULT_FIRST_WIN_POOL_EMPTY_LABEL
      : null,
    poolExhausted,
    poolExhaustedText: poolExhausted ? RESULT_POOL_EMPTY_TEXT : null,
    duplicate,
    duplicateText,
    settlementApplied,
    fragmentsEarned,
    tokenAwardVisible,
    tokenEarned,
    tokenBalance,
    tokenAwardText,
    tokenBalanceText,
    noRewardText,
    abortKeepText,
    unlockQueue,
    hasUnlocks: unlockQueue.length > 0,
    failureLines,
    detailRows,
    hasDetails: detailRows.length > 0,
    detailEmptyText: RESULT_DETAIL_EMPTY_TEXT,
    replayLabel: RESULT_PRIMARY_LABELS.replay,
    homeLabel: RESULT_PRIMARY_LABELS.home,
    unlockLinkLabel: RESULT_UNLOCK_LINK_LABEL,
    detailOpenLabel: RESULT_DETAIL_OPEN_LABEL,
    detailCloseLabel: RESULT_DETAIL_CLOSE_LABEL,
    detailHint: RESULT_DETAIL_HINT,
  });
}

export function activeUnlockQueue(
  queue: readonly ResultUnlockView[],
): readonly ResultUnlockView[] {
  return Object.freeze([...queue]);
}

export function acknowledgeResultUnlock(
  queue: readonly ResultUnlockView[],
  targetId?: string,
): readonly ResultUnlockView[] {
  return Object.freeze(
    acknowledgeUnlock(queue, targetId).map((notice) =>
      Object.freeze({ ...notice }),
    ) as ResultUnlockView[],
  );
}

export function skipResultUnlocks(
  queue: readonly ResultUnlockView[],
): readonly ResultUnlockView[] {
  return Object.freeze(
    skipUnlockQueue(queue).map((notice) =>
      Object.freeze({ ...notice }),
    ) as ResultUnlockView[],
  );
}
