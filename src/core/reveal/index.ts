import type {
  MatchPhase,
  PublicMatchSnapshot,
  RevealSideSummary,
  RevealSummary,
  RevealTechSummary,
  WallSnapshot,
} from "../match/index.ts";

export const REVEAL_SCREEN_ID = "SCR-07" as const;
export const REVEAL_PAGE_ID = "SCR-07" as const;
export const REVEAL_STATE_IDS = Object.freeze({
  wait: "SCR07-W01",
  reveal: "SCR07-W02",
} as const);
export const REVEAL_AUTO_ENTER_MS = 2000 as const;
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
export const REVEAL_TITLE = "本轮结果";
export const REVEAL_PLAYER_HEADING = "己方";
export const REVEAL_AI_HEADING = "对手";
export const REVEAL_SKIP_LABEL = "跳过展示";
export const REVEAL_AUTO_HINT = "展示结束自动进入战斗";
export const REVEAL_PRIVACY_NOTE = "只展示结果，不回放操作过程与私有兵营。";
export const REVEAL_EMPTY_VALUE = "无";
export const REVEAL_TIMER_TEXT = "—";
export const REVEAL_BACK_LABEL = "‹";
export const REVEAL_SETTINGS_LABEL = "置";
export const REVEAL_ROW_LABELS = Object.freeze({
  units: "新兵入场",
  generals: "召出武将",
  tech: "科技选择",
} as const);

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

export interface RevealRowView {
  readonly key: "units" | "generals" | "tech";
  readonly label: string;
  readonly entries: readonly string[];
  readonly value: string;
}

export interface RevealSideView {
  readonly side: "player" | "ai";
  readonly heading: string;
  readonly units: RevealRowView;
  readonly generals: RevealRowView;
  readonly tech: RevealRowView;
  readonly rows: readonly RevealRowView[];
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
  readonly revealTitle: string;
  readonly revealSides: readonly RevealSideView[];
  readonly privacyNote: string;
  readonly skipAllowed: boolean;
  readonly skipLabel: string;
  readonly autoHint: string;
  readonly revealRemainingMs: number;
  readonly autoEnterMs: number;
  readonly enemyWall: RevealWallView;
  readonly allyWall: RevealWallView;
}

export function resolveLockRevealStateId(
  phase: MatchPhase,
): LockRevealStateId | null {
  if (phase === "lock_wait") return REVEAL_STATE_IDS.wait;
  if (phase === "reveal") return REVEAL_STATE_IDS.reveal;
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

function lookupName(
  rows: readonly RevealTableRow[] | undefined,
  id: string,
): string {
  if (!rows) return id;
  const found = rows.find((row) => row.id === id);
  return found?.name && found.name.length > 0 ? found.name : id;
}

function formatUnits(
  summary: RevealSideSummary | null,
  tables: RevealTableRows,
): readonly string[] {
  if (!summary) return [];
  const counts = new Map<string, { readonly label: string; count: number }>();
  for (const unit of summary.units) {
    if (unit.kind !== "unit") continue;
    const label = lookupName(tables.units, unit.refId);
    const existing = counts.get(unit.refId);
    if (existing) {
      existing.count += 1;
      if (existing.label !== label) {
        counts.delete(unit.refId);
        counts.set(unit.refId, { label, count: existing.count });
      }
    } else {
      counts.set(unit.refId, { label, count: 1 });
    }
  }
  return [...counts.values()].map((entry) => `${entry.label} ×${entry.count}`);
}

function formatGenerals(
  summary: RevealSideSummary | null,
  tables: RevealTableRows,
): readonly string[] {
  if (!summary) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of summary.generals) {
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(lookupName(tables.generals, id));
  }
  return out;
}

function formatTech(tech: RevealTechSummary | null): readonly string[] {
  if (!tech) return [];
  return [`${tech.name} T${tech.tier}`];
}

function joinEntries(entries: readonly string[]): string {
  return entries.length === 0 ? REVEAL_EMPTY_VALUE : entries.join(" · ");
}

function buildRow(
  key: RevealRowView["key"],
  entries: readonly string[],
): RevealRowView {
  return Object.freeze({
    key,
    label: REVEAL_ROW_LABELS[key],
    entries: Object.freeze([...entries]),
    value: joinEntries(entries),
  });
}

export function buildRevealSideView(
  side: "player" | "ai",
  summary: RevealSideSummary | null,
  tables: RevealTableRows = {},
): RevealSideView {
  const units = buildRow("units", formatUnits(summary, tables));
  const generals = buildRow("generals", formatGenerals(summary, tables));
  const tech = buildRow("tech", formatTech(summary?.tech ?? null));
  const rows = Object.freeze([units, generals, tech]);
  return Object.freeze({
    side,
    heading: side === "player" ? REVEAL_PLAYER_HEADING : REVEAL_AI_HEADING,
    units,
    generals,
    tech,
    rows,
  });
}

export function buildRevealSideViews(
  summary: RevealSummary | null,
  tables: RevealTableRows = {},
): readonly RevealSideView[] {
  return Object.freeze([
    buildRevealSideView("player", summary?.player ?? null, tables),
    buildRevealSideView("ai", summary?.ai ?? null, tables),
  ]);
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
  tables: RevealTableRows = {},
): LockRevealView {
  const stateId = resolveLockRevealStateId(snapshot.phase);
  const phaseLabel = describeRevealPhase(snapshot.phase);
  const revealSummary =
    snapshot.phase === "reveal" || snapshot.phase === "battle"
      ? snapshot.reveal
      : null;
  const revealSides = buildRevealSideViews(revealSummary, tables);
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
  const revealRemainingMs =
    snapshot.phase === "reveal" ? Math.max(0, snapshot.remainingMs) : 0;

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
    revealTitle: REVEAL_TITLE,
    revealSides,
    privacyNote: REVEAL_PRIVACY_NOTE,
    skipAllowed: snapshot.phase === "reveal",
    skipLabel: REVEAL_SKIP_LABEL,
    autoHint: REVEAL_AUTO_HINT,
    revealRemainingMs,
    autoEnterMs: REVEAL_AUTO_ENTER_MS,
    enemyWall: toWallView("enemy", snapshot.walls.ai, null),
    allyWall: toWallView("ally", snapshot.walls.player, playerPendingEntry(snapshot)),
  });
}
