import { deriveStreamSeed, Xorshift32Stream } from "../rng/index.ts";

export type MatchmakingTableRows = Readonly<
  Record<string, readonly Record<string, unknown>[]>
>;

export interface MatchLineupMember {
  readonly id: string;
  readonly name: string;
  readonly glyph: string;
}

export const MATCH_SCREEN_ID = "SCR-04" as const;
export const MATCH_PAGE_ID = "SCR-04" as const;

export const MATCH_FRAME_IDS = Object.freeze({
  matching: "SCR-04a",
  success: "SCR-04b",
  failed: "SCR-04a",
  canceled: "SCR-04a",
} as const);

export type MatchFrameId = (typeof MATCH_FRAME_IDS)[keyof typeof MATCH_FRAME_IDS];

export const MATCH_STATE_IDS = Object.freeze({
  matching: "SCR04-M01",
  success: "SCR04-M02",
  canceled: "SCR04-M03",
  failed: "SCR04-M04",
  cancelConfirm: "SCR04-M05",
} as const);

export type MatchStateId = (typeof MATCH_STATE_IDS)[keyof typeof MATCH_STATE_IDS];

export const MATCH_AI_MATCH_DELAY_MIN_MS = 800 as const;
export const MATCH_AI_MATCH_DELAY_MAX_MS = 1500 as const;
export const MATCH_AI_MATCH_DELAY_MS = 1500 as const;
export const MATCH_AUTO_ENTER_MS = 2560 as const;
export const MATCH_DEFAULT_AI_SEED = 20261219 as const;
export const MATCH_SLOT_COUNT = 3 as const;
export const MATCH_TOPBAR_HEIGHT = 88 as const;
export const MATCH_CONTENT_PADDING = 16 as const;
export const MATCH_CONTENT_GAP = 12 as const;
export const MATCH_ACTION_HEIGHT = 88 as const;
export const MATCH_SQUAD_PADDING = 12 as const;
export const MATCH_SQUAD_HEADER_HEIGHT = 32 as const;
export const MATCH_SQUAD_ROW_HEIGHT = 72 as const;
export const MATCH_SQUAD_GAP = 10 as const;
export const MATCH_AVATAR_SIZE = 56 as const;
export const MATCH_SLOT_GAP = 10 as const;
export const MATCH_SLOT_PADDING = 8 as const;
export const MATCH_RING_SIZE = 200 as const;
export const MATCH_RING_CORE_SIZE = 146 as const;
export const MATCH_FACE_SIZE = 104 as const;
export const MATCH_COUNTDOWN_SIZE = 44 as const;
export const MATCH_FAILED_BUTTON_GAP = 12 as const;
export const MATCH_FAILED_REASON_MIN_HEIGHT = 120 as const;

export const MATCH_TITLE = "对局匹配";
export const MATCH_OPPONENT_HEADING = "对手出战阵容";
export const MATCH_PLAYER_HEADING = "我的出战阵容";
export const MATCH_OPPONENT_PENDING_STAT = "匹配中…";
export const MATCH_OPPONENT_READY_STAT = "✓ 已就绪";
export const MATCH_PLAYER_MATCHING_STAT = "沿用阵容页";
export const MATCH_PLAYER_READY_STAT = "✓ 已就绪";
export const MATCH_OPPONENT_PENDING_AVATAR = "?";
export const MATCH_OPPONENT_PENDING_NAME = "待定";
export const MATCH_EMPTY_SLOT_AVATAR = "—";
export const MATCH_EMPTY_SLOT_NAME = "空位";
export const MATCH_UNIT_POOL_LABEL = "兵种";
export const MATCH_UNIT_POOL_PENDING = "待定";
export const MATCH_RING_CORE_LABEL = "匹配";
export const MATCH_MATCHING_TEXT = "正在匹配对手…";
export const MATCH_MATCHING_HINT = "AI 对手组建中，请稍候";
export const MATCH_READY_TEXT = "✓ 对手已就绪";
export const MATCH_SUCCESS_TITLE = "匹配成功";
export const MATCH_SUCCESS_SUBTITLE = "✓ 双方已就绪";
export const MATCH_VS_LABEL = "VS";
export const MATCH_ALLY_FACE = "我";
export const MATCH_ALLY_LABEL = "我方";
export const MATCH_OPPONENT_FACE = "敌";
export const MATCH_OPPONENT_LABEL = "对手";
export const MATCH_SUCCESS_HINT =
  "点击「进入战斗」立即进入 · 不点则自动进入";
export const MATCH_ENTER_BATTLE_LABEL = "进入战斗";
export const MATCH_CANCEL_LABEL = "取消匹配";
export const MATCH_RETRY_LABEL = "重试";
export const MATCH_RETURN_LABEL = "返回";
export const MATCH_FAILED_REASON = "AI 阵容生成异常，请重试或返回主界面";
export const MATCH_AI_CONFIG_FAILURE_REASON =
  "AI 阵容生成异常：未找到可用武将配置";

export type MatchmakingPhase = "matching" | "success" | "failed" | "canceled";

export interface MatchAiLineupContext {
  readonly attempt: number;
  readonly seed: number;
  readonly tables: MatchmakingTableRows | null;
  readonly maxSelected: number;
  readonly playerGeneralIds: readonly string[];
  /** Persistent save meta.matches_played; 0 = first ever AI match. */
  readonly playerMatchesPlayed?: number;
}

export const FIRST_MATCH_AI_GENERAL_ID = "gen_guanyu" as const;

export interface MatchAiLineupSuccess {
  readonly ok: true;
  readonly members: readonly MatchLineupMember[];
}

export interface MatchAiLineupFailure {
  readonly ok: false;
  readonly reason: string;
}

export type MatchAiLineupResult = MatchAiLineupSuccess | MatchAiLineupFailure;

export type MatchAiLineupGenerator = (
  context: MatchAiLineupContext,
) =>
  | readonly MatchLineupMember[]
  | MatchAiLineupResult;

export interface MatchStateInput {
  readonly phase: MatchmakingPhase;
  readonly cancelConfirmOpen: boolean;
  readonly canceled: boolean;
  readonly failureReason: string | null;
}

export function resolveMatchmakingStateId(input: MatchStateInput): MatchStateId {
  if (input.cancelConfirmOpen) return MATCH_STATE_IDS.cancelConfirm;
  if (input.canceled || input.phase === "canceled") return MATCH_STATE_IDS.canceled;
  if (input.phase === "failed") return MATCH_STATE_IDS.failed;
  if (input.phase === "success") return MATCH_STATE_IDS.success;
  return MATCH_STATE_IDS.matching;
}

export function resolveMatchFrameId(
  phase: MatchmakingPhase,
): MatchFrameId {
  if (phase === "success") return MATCH_FRAME_IDS.success;
  if (phase === "failed") return MATCH_FRAME_IDS.failed;
  if (phase === "canceled") return MATCH_FRAME_IDS.canceled;
  return MATCH_FRAME_IDS.matching;
}

export function firstGlyph(name: string): string {
  const chars = Array.from(name.trim());
  return chars.length > 0 ? chars[0] : "将";
}

export function normalizeMatchDelayMs(value: unknown): number {
  if (value === undefined || value === null) return MATCH_AI_MATCH_DELAY_MS;
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new RangeError("matchDelayMs must be a finite number");
  }
  if (
    value < MATCH_AI_MATCH_DELAY_MIN_MS ||
    value > MATCH_AI_MATCH_DELAY_MAX_MS
  ) {
    throw new RangeError(
      `matchDelayMs must be between ${MATCH_AI_MATCH_DELAY_MIN_MS} and ${MATCH_AI_MATCH_DELAY_MAX_MS}`,
    );
  }
  return Math.round(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asNonEmptyString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : null;
}

function rowsOf(
  tables: MatchmakingTableRows | null | undefined,
  name: string,
): readonly Record<string, unknown>[] {
  const rows = tables?.[name];
  if (!Array.isArray(rows)) return [];
  return rows.filter(isRecord);
}

export function readGeneralMembers(
  tables: MatchmakingTableRows | null | undefined,
): readonly MatchLineupMember[] {
  const members: MatchLineupMember[] = [];
  const seen = new Set<string>();
  for (const row of rowsOf(tables, "generals")) {
    if (row.enabled === false) continue;
    const id = asNonEmptyString(row.id);
    if (id === null || seen.has(id)) continue;
    const name = asNonEmptyString(row.name) ?? id;
    seen.add(id);
    members.push(
      Object.freeze({
        id,
        name,
        glyph: firstGlyph(name),
      }),
    );
  }
  return Object.freeze(members);
}

export function makeLineupMember(
  id: string,
  name?: string | null,
): MatchLineupMember {
  const trimmedId = id.trim();
  const resolvedName =
    typeof name === "string" && name.trim().length > 0 ? name.trim() : trimmedId;
  return Object.freeze({
    id: trimmedId,
    name: resolvedName,
    glyph: firstGlyph(resolvedName),
  });
}

export function resolveLineupMembers(
  tables: MatchmakingTableRows | null | undefined,
  ids: readonly string[],
): readonly MatchLineupMember[] {
  const names = new Map<string, string>();
  for (const row of rowsOf(tables, "generals")) {
    const id = asNonEmptyString(row.id);
    if (id === null) continue;
    const name = asNonEmptyString(row.name);
    if (name !== null) names.set(id, name);
  }
  const members: MatchLineupMember[] = [];
  const seen = new Set<string>();
  for (const raw of ids) {
    const id = typeof raw === "string" ? raw.trim() : "";
    if (id.length === 0 || seen.has(id)) continue;
    seen.add(id);
    members.push(makeLineupMember(id, names.get(id) ?? null));
  }
  return Object.freeze(members);
}

export function normalizeLineupMembers(
  members: readonly MatchLineupMember[] | null | undefined,
): readonly MatchLineupMember[] {
  if (!members) return Object.freeze([]);
  const result: MatchLineupMember[] = [];
  for (const member of members) {
    if (!isRecord(member)) continue;
    const id = asNonEmptyString(member.id);
    const name = asNonEmptyString(member.name) ?? id;
    if (id === null || name === null) continue;
    const glyph = asNonEmptyString(member.glyph) ?? firstGlyph(name);
    result.push(
      Object.freeze({
        id,
        name,
        glyph: Array.from(glyph)[0] ?? firstGlyph(name),
      }),
    );
  }
  return Object.freeze(result);
}

export const MATCH_UNIT_POOL_FALLBACK_COUNT = 6 as const;

export function readUnitMembers(
  tables: MatchmakingTableRows | null | undefined,
): readonly MatchLineupMember[] {
  const glyphByUnit = new Map<string, string>();
  for (const row of rowsOf(tables, "characters")) {
    if (row.char_type !== "unit") continue;
    const unitId = asNonEmptyString(row.unit_id);
    const glyph = asNonEmptyString(row.glyph);
    if (unitId !== null && glyph !== null && !glyphByUnit.has(unitId)) {
      glyphByUnit.set(unitId, Array.from(glyph)[0] ?? glyph);
    }
  }
  const members: MatchLineupMember[] = [];
  const seen = new Set<string>();
  for (const row of rowsOf(tables, "units")) {
    if (row.enabled === false) continue;
    const id = asNonEmptyString(row.id);
    if (id === null || seen.has(id)) continue;
    const name = asNonEmptyString(row.name) ?? id;
    seen.add(id);
    members.push(
      Object.freeze({
        id,
        name,
        glyph: glyphByUnit.get(id) ?? firstGlyph(name),
      }),
    );
  }
  return Object.freeze(members);
}

export function resolveUnitPoolMembers(
  tables: MatchmakingTableRows | null | undefined,
  ids: readonly string[] | null | undefined,
  fallbackCount: number = MATCH_UNIT_POOL_FALLBACK_COUNT,
): readonly MatchLineupMember[] {
  const all = readUnitMembers(tables);
  const byId = new Map(all.map((member) => [member.id, member]));
  const selected: MatchLineupMember[] = [];
  const seen = new Set<string>();
  for (const raw of ids ?? []) {
    const id = asNonEmptyString(raw);
    if (id === null || seen.has(id)) continue;
    const member = byId.get(id);
    if (!member) continue;
    seen.add(id);
    selected.push(member);
  }
  if (selected.length === 0) {
    const count = Math.max(0, Math.floor(fallbackCount));
    return Object.freeze(all.slice(0, Math.min(count, all.length)));
  }
  return Object.freeze(selected);
}

export function deriveFormationUnitPoolIds(
  tables: MatchmakingTableRows | null | undefined,
  generalIds: readonly string[],
): readonly string[] {
  const formationByGeneral = new Map<string, string>();
  for (const row of rowsOf(tables, "formations")) {
    if (row.enabled === false) continue;
    const formationId = asNonEmptyString(row.id);
    const generalId = asNonEmptyString(row.general_id);
    if (formationId !== null && generalId !== null) {
      formationByGeneral.set(generalId, formationId);
    }
  }
  const unitIdsByFormation = new Map<string, string[]>();
  const tagsByFormation = new Map<string, string[]>();
  for (const row of rowsOf(tables, "formation_slots")) {
    const formationId = asNonEmptyString(row.formation_id);
    if (formationId === null) continue;
    const requiredUnitId = asNonEmptyString(row.required_unit_id);
    if (requiredUnitId !== null && requiredUnitId !== "@general") {
      const unitIds = unitIdsByFormation.get(formationId) ?? [];
      if (!unitIds.includes(requiredUnitId)) unitIds.push(requiredUnitId);
      unitIdsByFormation.set(formationId, unitIds);
      continue;
    }
    if (requiredUnitId === "@general") continue;
    const tag = asNonEmptyString(row.required_tag);
    if (tag === null) continue;
    const tags = tagsByFormation.get(formationId) ?? [];
    if (!tags.includes(tag)) tags.push(tag);
    tagsByFormation.set(formationId, tags);
  }
  const requiredUnitIds = new Set<string>();
  const requiredTags = new Set<string>();
  for (const generalId of generalIds) {
    const formationId = formationByGeneral.get(generalId);
    if (!formationId) continue;
    for (const unitId of unitIdsByFormation.get(formationId) ?? []) {
      requiredUnitIds.add(unitId);
    }
    for (const tag of tagsByFormation.get(formationId) ?? []) {
      requiredTags.add(tag);
    }
  }
  if (requiredUnitIds.size === 0 && requiredTags.size === 0) {
    return Object.freeze([]);
  }
  const ids: string[] = [];
  for (const row of rowsOf(tables, "units")) {
    if (row.enabled === false) continue;
    const id = asNonEmptyString(row.id);
    if (id === null) continue;
    if (requiredUnitIds.has(id)) {
      ids.push(id);
      continue;
    }
    const tags = Array.isArray(row.tags)
      ? row.tags
          .map(asNonEmptyString)
          .filter((tag): tag is string => tag !== null)
      : [];
    if (tags.some((tag) => requiredTags.has(tag))) ids.push(id);
  }
  return Object.freeze(ids);
}

export function resolveFormationUnitPoolMembers(
  tables: MatchmakingTableRows | null | undefined,
  generalIds: readonly string[],
): readonly MatchLineupMember[] {
  const ids = deriveFormationUnitPoolIds(tables, generalIds);
  if (ids.length === 0) return readUnitMembers(tables);
  return resolveUnitPoolMembers(tables, ids, 0);
}

export function resolveAiSeed(value: unknown): number {
  if (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value > 0 &&
    value <= 0xffffffff
  ) {
    return value >>> 0;
  }
  return MATCH_DEFAULT_AI_SEED;
}

export function generateDefaultAiLineup(
  context: MatchAiLineupContext,
): MatchAiLineupResult {
  const pool = [...readGeneralMembers(context.tables)];
  const count = Math.max(1, Math.floor(context.maxSelected));
  if (pool.length === 0) {
    return Object.freeze({
      ok: false as const,
      reason: MATCH_AI_CONFIG_FAILURE_REASON,
    });
  }
  if (context.playerMatchesPlayed === 0) {
    const guanyu = pool.find((member) => member.id === FIRST_MATCH_AI_GENERAL_ID);
    if (guanyu === undefined) {
      return Object.freeze({
        ok: false as const,
        reason: MATCH_AI_CONFIG_FAILURE_REASON,
      });
    }
    return Object.freeze({
      ok: true as const,
      members: Object.freeze([makeLineupMember(guanyu.id, guanyu.name)]),
    });
  }
  const stream = new Xorshift32Stream(
    deriveStreamSeed(resolveAiSeed(context.seed), "ai.draw"),
  );
  for (let index = pool.length - 1; index > 0; index -= 1) {
    const swapIndex = stream.nextUint32() % (index + 1);
    const current = pool[index];
    pool[index] = pool[swapIndex];
    pool[swapIndex] = current;
  }
  const selected = pool.slice(0, Math.min(count, pool.length));
  return Object.freeze({
    ok: true as const,
    members: Object.freeze(selected.map((member) => makeLineupMember(member.id, member.name))),
  });
}

export function normalizeAiLineupResult(
  raw:
    | readonly MatchLineupMember[]
    | MatchAiLineupResult
    | null
    | undefined,
): MatchAiLineupResult {
  if (raw === null || raw === undefined) {
    return Object.freeze({
      ok: false as const,
      reason: MATCH_FAILED_REASON,
    });
  }
  if (Array.isArray(raw)) {
    const members = normalizeLineupMembers(raw as readonly MatchLineupMember[]);
    if (members.length === 0) {
      return Object.freeze({
        ok: false as const,
        reason: MATCH_AI_CONFIG_FAILURE_REASON,
      });
    }
    return Object.freeze({ ok: true as const, members });
  }
  const result = raw as MatchAiLineupResult;
  if (result.ok === true) {
    const members = normalizeLineupMembers(result.members);
    if (members.length === 0) {
      return Object.freeze({
        ok: false as const,
        reason: MATCH_AI_CONFIG_FAILURE_REASON,
      });
    }
    return Object.freeze({ ok: true as const, members });
  }
  const reason =
    asNonEmptyString(result.reason) ?? MATCH_FAILED_REASON;
  return Object.freeze({ ok: false as const, reason });
}
