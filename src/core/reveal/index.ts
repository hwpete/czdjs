import type {
  MatchPhase,
  PublicMatchSnapshot,
  WallSnapshot,
} from "../match/index.ts";

export const REVEAL_SCREEN_ID = "SCR-07" as const;
export const REVEAL_PAGE_ID = "SCR-07" as const;
export const REVEAL_STATE_IDS = Object.freeze({
  wait: "SCR07-W01",
} as const);
export const REVEAL_SCREEN_RAW_ID = "SCR07";

export const REVEAL_WAIT_TITLE = "已锁定";
export const REVEAL_WAIT_HINT = "锁定后不可再操作";
export const REVEAL_WAIT_OP_LABEL = "等待对手…";
export const REVEAL_PLAYER_LOCKED_LABEL = "己方 已锁定";
export const REVEAL_PLAYER_LOCKED_TIMEOUT_LABEL = "己方 已锁定（超时）";
export const REVEAL_PLAYER_PREPARING_LABEL = "己方 准备中…";
export const REVEAL_AI_LOCKED_LABEL = "对手 已锁定";
export const REVEAL_AI_LOCKED_TIMEOUT_LABEL = "对手 已锁定（超时）";
export const REVEAL_AI_PREPARING_LABEL = "对手 准备中…";
export const REVEAL_TIMER_TEXT = "—";
export const REVEAL_BACK_LABEL = "‹";
export const REVEAL_SETTINGS_LABEL = "置";

export type LockRevealStateId =
  (typeof REVEAL_STATE_IDS)[keyof typeof REVEAL_STATE_IDS];

export interface RevealTableRow {
  readonly id?: string;
  readonly name?: string;
  readonly enabled?: boolean;
}

export interface RevealTableRows {
  readonly units?: readonly RevealTableRow[];
  readonly generals?: readonly RevealTableRow[];
}

export interface RevealWallView {
  readonly side: "enemy" | "ally";
  readonly hp: number;
  readonly maxHp: number;
  readonly ratio: number;
  readonly hpText: string;
  readonly percentText: string;
  readonly pendingEntry: number | null;
}

export interface LockRevealView {
  readonly screenId: typeof REVEAL_SCREEN_ID;
  readonly pageId: typeof REVEAL_PAGE_ID;
  readonly stateId: LockRevealStateId | null;
  readonly phase: MatchPhase;
  readonly phaseLabel: string;
  readonly round: number;
  readonly roundsTotal: number;
  readonly chipText: string;
  readonly timerText: string;
  readonly playerLocked: boolean;
  readonly aiLocked: boolean;
  readonly playerLockedByTimeout: boolean;
  readonly aiLockedByTimeout: boolean;
  readonly playerStatusLabel: string;
  readonly aiStatusLabel: string;
  readonly waitTitle: string;
  readonly waitHint: string;
  readonly waitOpLabel: string;
  readonly enemyWall: RevealWallView;
  readonly allyWall: RevealWallView;
}

export function resolveLockRevealStateId(
  phase: MatchPhase,
): LockRevealStateId | null {
  if (phase === "lock_wait") return REVEAL_STATE_IDS.wait;
  return null;
}

export function describeRevealPhase(phase: MatchPhase): string {
  switch (phase) {
    case "lock_wait":
      return "等待";
    case "reveal":
      return "公开";
    case "battle":
      return "战斗";
    case "prep":
      return "备战";
    case "round_check":
      return "回合检查";
    case "settle":
      return "结算";
    case "abort":
      return "离局";
    default:
      return "准备";
  }
}

function toWallView(
  side: "enemy" | "ally",
  wall: WallSnapshot,
  pendingEntry: number | null,
): RevealWallView {
  const maxHp = Math.max(0, wall.maxHp);
  const hp = Math.max(0, wall.hp);
  const ratio = maxHp > 0 ? Math.max(0, Math.min(1, hp / maxHp)) : 0;
  return Object.freeze({
    side,
    hp,
    maxHp,
    ratio,
    hpText: String(Math.round(hp)),
    percentText: `${Math.round(ratio * 100)}%`,
    pendingEntry,
  });
}

function playerPendingEntry(snapshot: PublicMatchSnapshot): number {
  let count = 0;
  for (const unit of snapshot.battlefield) {
    if (unit.side === "player" && unit.status === "pending_entry") {
      count += 1;
    }
  }
  return count;
}

export function buildLockRevealView(
  snapshot: PublicMatchSnapshot,
  _tables: RevealTableRows = {},
): LockRevealView {
  const stateId = resolveLockRevealStateId(snapshot.phase);
  const phaseLabel = describeRevealPhase(snapshot.phase);
  const playerLocked = snapshot.playerLocked;
  const aiLocked = snapshot.aiLocked;
  const playerStatusLabel = playerLocked
    ? snapshot.playerLockedByTimeout
      ? REVEAL_PLAYER_LOCKED_TIMEOUT_LABEL
      : REVEAL_PLAYER_LOCKED_LABEL
    : REVEAL_PLAYER_PREPARING_LABEL;
  const aiStatusLabel = aiLocked
    ? snapshot.aiLockedByTimeout
      ? REVEAL_AI_LOCKED_TIMEOUT_LABEL
      : REVEAL_AI_LOCKED_LABEL
    : REVEAL_AI_PREPARING_LABEL;

  return Object.freeze({
    screenId: REVEAL_SCREEN_ID,
    pageId: REVEAL_PAGE_ID,
    stateId,
    phase: snapshot.phase,
    phaseLabel,
    round: snapshot.round,
    roundsTotal: snapshot.roundsTotal,
    chipText: `第 ${snapshot.round}/${snapshot.roundsTotal} 回合 · ${phaseLabel}`,
    timerText: REVEAL_TIMER_TEXT,
    playerLocked,
    aiLocked,
    playerLockedByTimeout: snapshot.playerLockedByTimeout,
    aiLockedByTimeout: snapshot.aiLockedByTimeout,
    playerStatusLabel,
    aiStatusLabel,
    waitTitle: REVEAL_WAIT_TITLE,
    waitHint: REVEAL_WAIT_HINT,
    waitOpLabel: REVEAL_WAIT_OP_LABEL,
    enemyWall: toWallView("enemy", snapshot.walls.ai, null),
    allyWall: toWallView("ally", snapshot.walls.player, playerPendingEntry(snapshot)),
  });
}
