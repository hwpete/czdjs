export type StarKind = "unit" | "general";

export const STAR_MAX = 5 as const;

export type ProgressionTableRows = Readonly<
  Record<string, readonly Record<string, unknown>[] | undefined>
>;

export interface ProgressionStep {
  readonly star: number;
  readonly hpPct: number;
  readonly attackPct: number;
  readonly upgradeTokens: number;
}

export interface ProgressionTrack {
  readonly kind: StarKind;
  readonly steps: readonly ProgressionStep[];
  readonly maxStar: number;
}

export interface ProgressionCatalog {
  readonly unit: ProgressionTrack | null;
  readonly general: ProgressionTrack | null;
  getStep(kind: StarKind, star: number): ProgressionStep | null;
  getMaxStar(kind: StarKind): number | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function readTrack(
  rows: readonly Record<string, unknown>[] | undefined,
  kind: StarKind,
): ProgressionTrack | null {
  if (!Array.isArray(rows) || rows.length === 0) return null;
  const byStar = new Map<number, ProgressionStep>();
  for (const row of rows) {
    if (!isRecord(row)) return null;
    const star = row.star;
    const hpPct = row.hp_pct;
    const attackPct = row.attack_pct;
    const upgradeTokens = row.upgrade_tokens;
    if (
      !isNonNegativeInt(star) ||
      star > STAR_MAX ||
      !isNonNegativeInt(hpPct) ||
      !isNonNegativeInt(attackPct) ||
      !isNonNegativeInt(upgradeTokens) ||
      byStar.has(star)
    ) {
      return null;
    }
    byStar.set(
      star,
      Object.freeze({ star, hpPct, attackPct, upgradeTokens }),
    );
  }
  if (byStar.size !== STAR_MAX + 1) return null;
  const steps: ProgressionStep[] = [];
  for (let star = 0; star <= STAR_MAX; star += 1) {
    const step = byStar.get(star);
    if (!step) return null;
    if (star === 0 && (step.hpPct !== 0 || step.attackPct !== 0)) return null;
    if (step.star < STAR_MAX && step.upgradeTokens <= 0) return null;
    if (step.star === STAR_MAX && step.upgradeTokens !== 0) return null;
    if (steps.length > 0) {
      const previous = steps[steps.length - 1];
      if (step.hpPct < previous.hpPct || step.attackPct < previous.attackPct) {
        return null;
      }
    }
    steps.push(step);
  }
  return Object.freeze({
    kind,
    steps: Object.freeze(steps),
    maxStar: STAR_MAX,
  });
}

export function createProgressionCatalog(
  tables: ProgressionTableRows,
): ProgressionCatalog {
  const unit = readTrack(tables.unit_progression, "unit");
  const general = readTrack(tables.general_progression, "general");
  const trackFor = (kind: StarKind): ProgressionTrack | null =>
    kind === "unit" ? unit : general;
  return Object.freeze({
    unit,
    general,
    getStep(kind: StarKind, star: number): ProgressionStep | null {
      if (!Number.isSafeInteger(star) || star < 0 || star > STAR_MAX) {
        return null;
      }
      return trackFor(kind)?.steps[star] ?? null;
    },
    getMaxStar(kind: StarKind): number | null {
      return trackFor(kind)?.maxStar ?? null;
    },
  });
}

export type StarUpgradeStatus =
  | "ready"
  | "max_star"
  | "insufficient_tokens"
  | "config_not_ready"
  | "invalid_star";

export interface StarUpgradeQuote {
  readonly kind: StarKind;
  readonly status: StarUpgradeStatus;
  readonly currentStar: number;
  readonly maxStar: number;
  readonly currentHpPct: number;
  readonly currentAttackPct: number;
  readonly nextHpPct: number | null;
  readonly nextAttackPct: number | null;
  readonly upgradeCost: number | null;
  readonly tokens: number;
  readonly shortfall: number;
  readonly canUpgrade: boolean;
}

function quoteFromTrack(
  kind: StarKind,
  track: ProgressionTrack | null,
  currentStar: number,
  tokens: number,
): StarUpgradeQuote {
  const tokenBalance = isNonNegativeInt(tokens) ? tokens : 0;
  if (track === null) {
    return Object.freeze({
      kind,
      status: "config_not_ready",
      currentStar: isNonNegativeInt(currentStar) ? currentStar : 0,
      maxStar: 0,
      currentHpPct: 0,
      currentAttackPct: 0,
      nextHpPct: null,
      nextAttackPct: null,
      upgradeCost: null,
      tokens: tokenBalance,
      shortfall: 0,
      canUpgrade: false,
    });
  }
  const validStar =
    Number.isSafeInteger(currentStar) &&
    currentStar >= 0 &&
    currentStar <= track.maxStar;
  const current = validStar ? track.steps[currentStar] : null;
  if (!current) {
    return Object.freeze({
      kind,
      status: "invalid_star",
      currentStar: Number.isSafeInteger(currentStar) ? currentStar : 0,
      maxStar: track.maxStar,
      currentHpPct: 0,
      currentAttackPct: 0,
      nextHpPct: null,
      nextAttackPct: null,
      upgradeCost: null,
      tokens: tokenBalance,
      shortfall: 0,
      canUpgrade: false,
    });
  }
  if (currentStar >= track.maxStar) {
    return Object.freeze({
      kind,
      status: "max_star",
      currentStar,
      maxStar: track.maxStar,
      currentHpPct: current.hpPct,
      currentAttackPct: current.attackPct,
      nextHpPct: null,
      nextAttackPct: null,
      upgradeCost: null,
      tokens: tokenBalance,
      shortfall: 0,
      canUpgrade: false,
    });
  }
  const next = track.steps[currentStar + 1];
  const cost = current.upgradeTokens;
  if (!next || !isNonNegativeInt(cost) || cost <= 0) {
    return Object.freeze({
      kind,
      status: "config_not_ready",
      currentStar,
      maxStar: track.maxStar,
      currentHpPct: current.hpPct,
      currentAttackPct: current.attackPct,
      nextHpPct: null,
      nextAttackPct: null,
      upgradeCost: null,
      tokens: tokenBalance,
      shortfall: 0,
      canUpgrade: false,
    });
  }
  const shortfall = Math.max(0, cost - tokenBalance);
  const status: StarUpgradeStatus =
    shortfall === 0 ? "ready" : "insufficient_tokens";
  return Object.freeze({
    kind,
    status,
    currentStar,
    maxStar: track.maxStar,
    currentHpPct: current.hpPct,
    currentAttackPct: current.attackPct,
    nextHpPct: next.hpPct,
    nextAttackPct: next.attackPct,
    upgradeCost: cost,
    tokens: tokenBalance,
    shortfall,
    canUpgrade: status === "ready",
  });
}

export function buildStarUpgradeQuote(
  catalog: ProgressionCatalog,
  kind: StarKind,
  currentStar: number,
  tokens: number,
): StarUpgradeQuote {
  return quoteFromTrack(
    kind,
    kind === "unit" ? catalog.unit : catalog.general,
    currentStar,
    tokens,
  );
}

export function starUpgradeStatusText(quote: StarUpgradeQuote): string {
  if (quote.status === "max_star") return "已满星";
  if (quote.status === "insufficient_tokens") {
    return `兵符不足，还差 ${quote.shortfall}`;
  }
  if (quote.status === "config_not_ready") return "配置未就绪";
  if (quote.status === "invalid_star") return "星级数据非法";
  return "";
}

export interface StarProgressionDraft {
  progression: {
    unit_stars: Record<string, number>;
    general_stars: Record<string, number>;
    tokens: number;
  };
}

export type StarUpgradeFailureCode =
  | "invalid_target"
  | "config_not_ready"
  | "invalid_star"
  | "max_star"
  | "insufficient_tokens"
  | "stale_star";

export interface StarUpgradeFailure {
  readonly ok: false;
  readonly code: StarUpgradeFailureCode;
  readonly message: string;
  readonly quote: StarUpgradeQuote | null;
}

export interface StarUpgradeApplied {
  readonly ok: true;
  readonly kind: StarKind;
  readonly id: string;
  readonly starBefore: number;
  readonly starAfter: number;
  readonly cost: number;
  readonly tokensBefore: number;
  readonly tokensAfter: number;
  readonly quoteAfter: StarUpgradeQuote;
}

export type StarUpgradeApplyResult = StarUpgradeApplied | StarUpgradeFailure;

function upgradeFailure(
  code: StarUpgradeFailureCode,
  message: string,
  quote: StarUpgradeQuote | null,
): StarUpgradeFailure {
  return Object.freeze({ ok: false, code, message, quote });
}

export function applyStarUpgradeToDraft(
  catalog: ProgressionCatalog,
  draft: StarProgressionDraft,
  kind: StarKind,
  id: string,
  expectedStar: number,
  targetExists = true,
): StarUpgradeApplyResult {
  if (
    (kind !== "unit" && kind !== "general") ||
    typeof id !== "string" ||
    id.trim().length === 0 ||
    !targetExists
  ) {
    return upgradeFailure("invalid_target", "配置未就绪", null);
  }
  const progression = draft?.progression;
  if (
    !isRecord(progression) ||
    !isRecord(progression.unit_stars) ||
    !isRecord(progression.general_stars) ||
    !isNonNegativeInt(progression.tokens)
  ) {
    return upgradeFailure("config_not_ready", "配置未就绪", null);
  }
  const stars =
    kind === "unit" ? progression.unit_stars : progression.general_stars;
  const rawStar = Object.prototype.hasOwnProperty.call(stars, id) ? stars[id] : 0;
  if (!isNonNegativeInt(rawStar) || rawStar > STAR_MAX) {
    const quote = buildStarUpgradeQuote(catalog, kind, rawStar as number, progression.tokens);
    return upgradeFailure("invalid_star", "星级数据非法", quote);
  }
  const tokensBefore = progression.tokens;
  const quote = buildStarUpgradeQuote(catalog, kind, rawStar, tokensBefore);
  if (quote.status === "config_not_ready") {
    return upgradeFailure("config_not_ready", "配置未就绪", quote);
  }
  if (quote.status === "invalid_star") {
    return upgradeFailure("invalid_star", "星级数据非法", quote);
  }
  if (!Number.isSafeInteger(expectedStar) || expectedStar !== rawStar) {
    return upgradeFailure("stale_star", "星级已变化，请重新确认", quote);
  }
  if (quote.status === "max_star") {
    return upgradeFailure("max_star", "已满星", quote);
  }
  if (quote.status === "insufficient_tokens") {
    return upgradeFailure(
      "insufficient_tokens",
      `兵符不足，还差 ${quote.shortfall}`,
      quote,
    );
  }
  const cost = quote.upgradeCost;
  if (cost === null || !isNonNegativeInt(cost) || cost <= 0) {
    return upgradeFailure("config_not_ready", "配置未就绪", quote);
  }
  const starAfter = rawStar + 1;
  const tokensAfter = tokensBefore - cost;
  stars[id] = starAfter;
  progression.tokens = tokensAfter;
  return Object.freeze({
    ok: true,
    kind,
    id,
    starBefore: rawStar,
    starAfter,
    cost,
    tokensBefore,
    tokensAfter,
    quoteAfter: buildStarUpgradeQuote(catalog, kind, starAfter, tokensAfter),
  });
}