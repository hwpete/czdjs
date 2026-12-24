import type { SaveData } from "../save/index.ts";

export const PROFILE_SCREEN_ID = "OVL-06" as const;
export const PROFILE_STATE_ID = "OVL06-PR01" as const;

export const PROFILE_NICKNAME_MIN = 2;
export const PROFILE_NICKNAME_MAX = 12;
export const PROFILE_NICKNAME_PREFIX = "主公";
export const PROFILE_DEFAULT_AVATAR_ID = "avatar_default";

export const PROFILE_UNAUTHORIZED_NOTICE =
  "未授权平台头像昵称，已使用本地默认资料";
export const PROFILE_PLATFORM_AUTHORIZED_LABEL = "已授权平台头像昵称";
export const PROFILE_MISSING_SAVE_NOTICE = "无本地存档，已使用默认资料";
export const PROFILE_PRIVACY_FOOTNOTE =
  "仅本地展示，不采集额外隐私；卸载或清除应用数据后进度不可恢复。";
export const PROFILE_FOOTNOTE = "卸载或清除应用数据后进度不可恢复。";
export const PROFILE_AGREEMENT_TEXT = "用户协议 / 隐私政策";
export const PROFILE_AGREEMENT_TRAILING = "待接入";
export const PROFILE_AGREEMENT_PENDING_NOTICE =
  "协议正文待接入，当前为占位";
export const PROFILE_RANK_CLOSED_TEXT = "天梯未开放";
export const PROFILE_RANK_FULL_TEXT = "段位 · 天梯未开放";
export const PROFILE_LEVEL_PLACEHOLDER = "—";
export const PROFILE_SAVE_VERSION_PREFIX = "v";

export const PROFILE_STATUS_DEFAULT_TEXT = "仅本地展示，不采集额外隐私";
export const PROFILE_STATUS_NO_SAVE_TEXT = "无本地存档，使用默认资料";
export const PROFILE_COPY_SUCCESS_TEXT = "玩家 ID 已复制";
export const PROFILE_COPY_FAILURE_TEXT = "复制失败，请稍后重试";
export const PROFILE_PLAYER_ID_LABEL = "玩家 ID";
export const PROFILE_COPY_LABEL = "复制";
export const PROFILE_STATS_HELPER = "首版仅支持 AI 本地对局";
export const PROFILE_STATS_EMPTY_HELPER =
  "暂无对局记录 · 完成首局 AI 对战后显示战绩";
export const PROFILE_COLLECTION_TITLE = "收集进度";
export const PROFILE_SOURCE_LOCAL = "本地资料";
export const PROFILE_SOURCE_AUTHORIZED = "平台昵称已授权";
export const PROFILE_SOURCE_NO_SAVE = "无本地存档";

export type ProfileStatusTone = "default" | "warning" | "success" | "failure";

export interface ProfileStatusLine {
  readonly tone: ProfileStatusTone;
  readonly text: string;
}

export const PROFILE_UNLOCK_GROUPS = Object.freeze([
  Object.freeze({ id: "general" as const, label: "武将" }),
  Object.freeze({ id: "weapon" as const, label: "武器" }),
  Object.freeze({ id: "armor" as const, label: "盔甲" }),
]);

/**
 * 本地内置最小敏感词词表（占位数据源）。
 * 设计侧规格 U21 仅确认“改名需要敏感词过滤”，D-04 未指定数据来源；
 * 首版使用本地内置最小词表，产品/合规确认正式词库后可通过
 * `sensitiveWords` 注入替换，不采集或上传任何数据。
 */
export const DEFAULT_PROFILE_SENSITIVE_WORDS: readonly string[] =
  Object.freeze([
    "傻逼",
    "傻b",
    "操你",
    "草泥马",
    "妈的",
    "贱人",
    "婊子",
    "法轮",
    "赌博",
    "毒品",
    "fuck",
    "shit",
    "bitch",
    "asshole",
  ]);

export type ProfileTableRows = Readonly<
  Record<string, readonly Record<string, unknown>[]>
>;

export interface ProfileUnlockTotals {
  readonly generals: number;
  readonly weapons: number;
  readonly armors: number;
}

export interface ProfileCatalog {
  readonly totals: ProfileUnlockTotals | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function tableRows(
  tables: ProfileTableRows | undefined,
  name: string,
): readonly Record<string, unknown>[] | null {
  if (!tables) return null;
  const rows = tables[name];
  if (!Array.isArray(rows)) return null;
  for (const row of rows) {
    if (!isRecord(row)) return null;
  }
  return rows;
}

export function createProfileCatalog(
  tables?: ProfileTableRows,
): ProfileCatalog {
  const generals = tableRows(tables, "generals");
  const equipment = tableRows(tables, "equipment");
  if (!generals || !equipment) {
    return Object.freeze({ totals: null });
  }
  let weapons = 0;
  let armors = 0;
  for (const row of equipment) {
    if (row.slot === "weapon") weapons += 1;
    else if (row.slot === "armor") armors += 1;
  }
  return Object.freeze({
    totals: Object.freeze({
      generals: generals.length,
      weapons,
      armors,
    }),
  });
}

export type ProfileSaveLike = Pick<
  SaveData,
  "save_version" | "player_profile" | "fragments" | "unlocked" | "meta"
> &
  Partial<Pick<SaveData, "settings" | "flags" | "loadout" | "teaching">>;

export interface ProfileFailureInfo {
  readonly code: string;
  readonly message: string;
}

export interface ProfileIdentityInput {
  readonly source: "platform" | "local_default";
  readonly nickname?: string | null;
  readonly avatarUrl?: string | null;
  readonly failure?: ProfileFailureInfo | null;
}

export type ProfileIdentitySource = "platform" | "local_default";

export interface ProfileUnlockProgressItem {
  readonly id: "general" | "weapon" | "armor";
  readonly label: string;
  readonly unlocked: number;
  readonly total: number | null;
  readonly text: string;
}

export interface ProfileView {
  readonly saveState: "ready" | "missing";
  readonly saveNotice: string | null;
  readonly identitySource: ProfileIdentitySource;
  readonly authorized: boolean;
  readonly identityNotice: string | null;
  readonly authorizedLabel: string | null;
  readonly avatarUrl: string | null;
  readonly avatarGlyph: string;
  readonly nickname: string;
  readonly levelText: string;
  readonly levelCaption: string;
  readonly playerId: string;
  readonly matchesPlayed: number;
  readonly wins: number;
  readonly winRateText: string;
  readonly hasPlayed: boolean;
  readonly rankText: string;
  readonly rankFullText: string;
  readonly statsHelper: string;
  readonly collectionTitle: string;
  readonly unlockProgress: readonly ProfileUnlockProgressItem[];
  readonly saveVersionText: string;
  readonly agreementText: string;
  readonly agreementLabel: string;
  readonly agreementTrailing: string;
  readonly privacyFootnote: string;
  readonly footnote: string;
  readonly playerIdLabel: string;
  readonly copyLabel: string;
  readonly baseStatus: ProfileStatusLine;
}

export interface BuildProfileViewOptions {
  readonly saveState?: "ready" | "missing";
  readonly saveNotice?: string | null;
  readonly identity?: ProfileIdentityInput | null;
  readonly catalog?: ProfileCatalog | null;
  readonly nicknameOverride?: string | null;
}

export type RenameFailureReason =
  | "too_short"
  | "too_long"
  | "invalid_chars"
  | "sensitive"
  | "duplicate";

export interface RenameValidationSuccess {
  readonly ok: true;
  readonly nickname: string;
}

export interface RenameValidationFailure {
  readonly ok: false;
  readonly reason: RenameFailureReason;
  readonly message: string;
}

export type RenameValidation = RenameValidationSuccess | RenameValidationFailure;

export interface ValidateNicknameOptions {
  readonly currentNickname?: string;
  readonly sensitiveWords?: readonly string[];
}

const NICKNAME_ALLOWED = /^[\u3400-\u4dbf\u4e00-\u9fffA-Za-z0-9]+$/u;
const NICKNAME_LENGTH_MESSAGE = "昵称长度需为 2–12 个字符";

function firstGlyph(nickname: string): string {
  const chars = Array.from(nickname.trim());
  return chars.length > 0 ? chars[0] : "主";
}

export function formatWinRate(wins: number, matchesPlayed: number): string {
  if (!Number.isFinite(matchesPlayed) || matchesPlayed <= 0) {
    return "0%";
  }
  const rate = Math.max(0, Math.min(1, wins / matchesPlayed));
  return `${Math.round(rate * 100)}%`;
}

export function validateNickname(
  input: string,
  options: ValidateNicknameOptions = {},
): RenameValidation {
  const nickname = typeof input === "string" ? input.trim() : "";
  const length = Array.from(nickname).length;
  if (length < PROFILE_NICKNAME_MIN) {
    return Object.freeze({
      ok: false,
      reason: "too_short",
      message: NICKNAME_LENGTH_MESSAGE,
    });
  }
  if (length > PROFILE_NICKNAME_MAX) {
    return Object.freeze({
      ok: false,
      reason: "too_long",
      message: NICKNAME_LENGTH_MESSAGE,
    });
  }
  if (!NICKNAME_ALLOWED.test(nickname)) {
    return Object.freeze({
      ok: false,
      reason: "invalid_chars",
      message: "昵称仅支持中文、字母和数字",
    });
  }
  const words =
    options.sensitiveWords ?? DEFAULT_PROFILE_SENSITIVE_WORDS;
  const lower = nickname.toLowerCase();
  for (const word of words) {
    if (typeof word !== "string") continue;
    const normalized = word.trim().toLowerCase();
    if (normalized.length > 0 && lower.includes(normalized)) {
      return Object.freeze({
        ok: false,
        reason: "sensitive",
        message: "昵称包含敏感词，请修改",
      });
    }
  }
  const current = (options.currentNickname ?? "").trim();
  if (current.length > 0 && nickname === current) {
    return Object.freeze({
      ok: false,
      reason: "duplicate",
      message: "新昵称不能与当前昵称相同",
    });
  }
  return Object.freeze({ ok: true, nickname });
}

function unlockProgress(
  save: ProfileSaveLike,
  catalog: ProfileCatalog | null | undefined,
): readonly ProfileUnlockProgressItem[] {
  const totals = catalog?.totals ?? null;
  const counts: Record<"general" | "weapon" | "armor", number> = {
    general: save.unlocked.generals.length,
    weapon: save.unlocked.weapons.length,
    armor: save.unlocked.armors.length,
  };
  const totalById: Record<"general" | "weapon" | "armor", number | null> = {
    general: totals ? totals.generals : null,
    weapon: totals ? totals.weapons : null,
    armor: totals ? totals.armors : null,
  };
  return Object.freeze(
    PROFILE_UNLOCK_GROUPS.map((group) => {
      const unlocked = counts[group.id];
      const total = totalById[group.id];
      const text =
        total !== null
          ? `${group.label} ${Math.min(unlocked, total)}/${total}`
          : `${group.label} 已解锁 ${unlocked}`;
      return Object.freeze({
        id: group.id,
        label: group.label,
        unlocked,
        total,
        text,
      });
    }),
  );
}

export function buildProfileView(
  save: ProfileSaveLike,
  options: BuildProfileViewOptions = {},
): ProfileView {
  const identity = options.identity ?? null;
  const authorized = identity?.source === "platform";
  const platformNickname =
    authorized &&
    typeof identity?.nickname === "string" &&
    identity.nickname.trim().length > 0
      ? identity.nickname.trim()
      : null;
  const override =
    typeof options.nicknameOverride === "string" &&
    options.nicknameOverride.trim().length > 0
      ? options.nicknameOverride.trim()
      : null;
  const nickname =
    override ?? platformNickname ?? save.player_profile.nickname;
  const avatarUrl =
    authorized && typeof identity?.avatarUrl === "string"
      ? identity.avatarUrl
      : null;
  const identityNotice = authorized
    ? null
    : identity?.failure?.code === "no_permission" ||
        identity?.failure?.code === "cancelled"
      ? PROFILE_UNAUTHORIZED_NOTICE
      : identity && identity.failure
        ? "平台头像昵称暂不可用，已使用本地默认资料"
        : PROFILE_UNAUTHORIZED_NOTICE;
  const saveState = options.saveState ?? "ready";
  const matchesPlayed = save.meta.matches_played;
  const wins = save.meta.wins;
  const hasPlayed = matchesPlayed > 0;
  const levelText = PROFILE_LEVEL_PLACEHOLDER;
  const levelCaption = authorized
    ? `等级 ${levelText} · ${PROFILE_SOURCE_AUTHORIZED}`
    : saveState === "missing"
      ? `等级 ${levelText} · ${PROFILE_SOURCE_NO_SAVE}`
      : `等级 ${levelText} · ${PROFILE_SOURCE_LOCAL}`;
  const baseStatus: ProfileStatusLine =
    saveState === "missing"
      ? Object.freeze({ tone: "warning", text: PROFILE_STATUS_NO_SAVE_TEXT })
      : identity && !authorized
        ? Object.freeze({
            tone: "warning",
            text: identityNotice ?? PROFILE_STATUS_DEFAULT_TEXT,
          })
        : Object.freeze({ tone: "default", text: PROFILE_STATUS_DEFAULT_TEXT });
  return Object.freeze({
    saveState,
    saveNotice:
      saveState === "missing"
        ? options.saveNotice ?? PROFILE_MISSING_SAVE_NOTICE
        : options.saveNotice ?? null,
    identitySource: authorized ? "platform" : "local_default",
    authorized,
    identityNotice,
    authorizedLabel: authorized ? PROFILE_PLATFORM_AUTHORIZED_LABEL : null,
    avatarUrl,
    avatarGlyph: firstGlyph(nickname),
    nickname,
    levelText,
    levelCaption,
    playerId: save.player_profile.player_id,
    matchesPlayed,
    wins,
    winRateText: formatWinRate(wins, matchesPlayed),
    hasPlayed,
    rankText: PROFILE_RANK_CLOSED_TEXT,
    rankFullText: PROFILE_RANK_FULL_TEXT,
    statsHelper: hasPlayed ? PROFILE_STATS_HELPER : PROFILE_STATS_EMPTY_HELPER,
    collectionTitle: PROFILE_COLLECTION_TITLE,
    unlockProgress: unlockProgress(save, options.catalog),
    saveVersionText: `${PROFILE_SAVE_VERSION_PREFIX}${save.save_version}`,
    agreementText: PROFILE_AGREEMENT_TEXT,
    agreementLabel: PROFILE_AGREEMENT_TEXT,
    agreementTrailing: PROFILE_AGREEMENT_TRAILING,
    privacyFootnote: PROFILE_PRIVACY_FOOTNOTE,
    footnote: PROFILE_FOOTNOTE,
    playerIdLabel: PROFILE_PLAYER_ID_LABEL,
    copyLabel: PROFILE_COPY_LABEL,
    baseStatus,
  });
}

export interface ProfileViewStateSnapshot {
  readonly profile: ProfileView;
  readonly renameState: "idle" | "editing" | "submitting" | "success" | "failure";
  readonly canEditNickname: boolean;
}

export function describeProfileState(
  view: ProfileView,
): "authorized" | "unauthorized" | "no_save" {
  if (view.saveState === "missing") return "no_save";
  return view.authorized ? "authorized" : "unauthorized";
}

export type ProfileRenameReason =
  | RenameFailureReason
  | "save_failed";

export interface ProfileRenameFailure {
  readonly ok: false;
  readonly reason: ProfileRenameReason;
  readonly message: string;
}

export type ProfileRenameResult =
  | RenameValidationSuccess
  | ProfileRenameFailure;

export interface ProfileSaveWriter {
  update(mutator: (draft: SaveData) => void): {
    readonly ok: true;
    readonly value: { readonly save: SaveData };
  } | {
    readonly ok: false;
    readonly message: string;
  };
}

export interface CommitNicknameRenameOptions {
  readonly currentNickname: string;
  readonly sensitiveWords?: readonly string[];
  readonly store: ProfileSaveWriter | null;
  readonly beforeWrite?: () => void;
}

export function commitNicknameRename(
  draft: string,
  options: CommitNicknameRenameOptions,
): ProfileRenameResult {
  const validation = validateNickname(draft, {
    currentNickname: options.currentNickname,
    sensitiveWords: options.sensitiveWords,
  });
  if (!validation.ok) {
    return Object.freeze({
      ok: false,
      reason: validation.reason,
      message: validation.message,
    });
  }
  if (!options.store) {
    return Object.freeze({
      ok: false,
      reason: "save_failed",
      message: "本地存档暂不可写，已保留原昵称",
    });
  }
  try {
    options.beforeWrite?.();
  } catch {
    return Object.freeze({
      ok: false,
      reason: "save_failed",
      message: "改名保存失败，已保留原昵称",
    });
  }
  let updatedNickname = "";
  const updated = options.store.update((data) => {
    data.player_profile.nickname = validation.nickname;
    updatedNickname = data.player_profile.nickname;
  });
  if (!updated.ok) {
    return Object.freeze({
      ok: false,
      reason: "save_failed",
      message: "改名保存失败，已保留原昵称",
    });
  }
  if (updated.value.save.player_profile.nickname !== validation.nickname) {
    return Object.freeze({
      ok: false,
      reason: "save_failed",
      message: "改名保存校验失败，已保留原昵称",
    });
  }
  return Object.freeze({ ok: true, nickname: updatedNickname });
}
