import type { SaveData, SaveSettings } from "../save/index.ts";

export const SETTINGS_SCREEN_ID = "SCR-10" as const;
export const SETTINGS_PAGE_ID = "SCR-10" as const;
export const SETTINGS_TITLE = "设置";

export const SETTINGS_STATE_IDS = Object.freeze([
  "SCR10-ST01",
  "SCR10-ST02",
  "SCR10-ST03",
  "SCR10-ST04",
  "SCR10-ST05",
  "SCR10-ST06",
] as const);

export const SETTINGS_STATE_ID_LOBBY = "SCR10-ST01" as const;
export const SETTINGS_STATE_ID_IN_GAME = "SCR10-ST02" as const;

export const SETTINGS_PREFERENCE_KEYS = Object.freeze([
  "music",
  "sfx",
  "vibration",
  "reduced_effects",
  "large_text",
  "high_contrast",
] as const);

export type SettingsPreferenceKey =
  (typeof SETTINGS_PREFERENCE_KEYS)[number];

export interface SettingsPreferences {
  readonly music: boolean;
  readonly sfx: boolean;
  readonly vibration: boolean;
  readonly reduced_effects: boolean;
  readonly large_text: boolean;
  readonly high_contrast: boolean;
}

export const DEFAULT_SETTINGS_PREFERENCES: SettingsPreferences =
  Object.freeze({
    music: true,
    sfx: true,
    vibration: true,
    reduced_effects: false,
    large_text: false,
    high_contrast: false,
  });

export const SETTINGS_GROUP_IDS = Object.freeze([
  "sound",
  "feedback",
  "display",
  "readability",
  "help",
  "other",
] as const);

export type SettingsGroupId = (typeof SETTINGS_GROUP_IDS)[number];

export type SettingsRowId =
  | "music"
  | "sfx"
  | "vibration"
  | "motion"
  | "large_text"
  | "high_contrast"
  | "customer_service"
  | "agreement"
  | "restore_defaults"
  | "version"
  | "feedback"
  | "profile";

export type SettingsRowKind = "toggle" | "segmented" | "action" | "info";

export interface SettingsRowDefinition {
  readonly id: SettingsRowId;
  readonly group: SettingsGroupId;
  readonly kind: SettingsRowKind;
  readonly label: string;
  readonly stateId: string;
}

export interface SettingsGroupDefinition {
  readonly id: SettingsGroupId;
  readonly label: string;
  readonly rows: readonly SettingsRowDefinition[];
  readonly note: string | null;
}

export const SETTINGS_AUDIO_BACKGROUND_NOTE =
  "切后台自动暂停全部音频；回前台恢复背景音乐且不重播短音效；iOS 静音键策略跟随平台。";
export const SETTINGS_PENDING_ACTION_NOTICE =
  "入口为占位，相关平台/正文内容待后续接入";
export const SETTINGS_FEEDBACK_PENDING_NOTICE =
  "意见反馈入口待接入，当前版本与配置版本以本页展示为准";
export const SETTINGS_CUSTOMER_SERVICE_PENDING_NOTICE =
  "联系客服入口待接入（抖音 IM 客服），当前为占位";
export const SETTINGS_AGREEMENT_PENDING_NOTICE =
  "协议正文由法务/发行提供，当前为占位入口";
export const SETTINGS_PROFILE_PENDING_NOTICE =
  "个人信息入口待接入（OVL-06）";
export const SETTINGS_RESTORE_SUCCESS_NOTICE = "已恢复默认设置（仅重置偏好）";
export const SETTINGS_SAVE_FAILURE_MESSAGE = "设置保存失败，已保留原设置";

export const SETTINGS_STATUS_DEFAULT_NOTICE = "设置即时生效，自动保存";
export const SETTINGS_STATUS_CUSTOMER_SERVICE_NOTICE = "联系客服待接入";
export const SETTINGS_STATUS_AGREEMENT_NOTICE =
  "用户协议正文待接入，当前为占位";
export const SETTINGS_STATUS_FEEDBACK_NOTICE = "意见反馈待接入";
export const SETTINGS_STATUS_SAVE_FAILURE_NOTICE = SETTINGS_SAVE_FAILURE_MESSAGE;
export const SETTINGS_STATUS_DEGRADED_NOTICE =
  "本地存档不可用，设置仅本次运行内生效";
export const SETTINGS_STATUS_RESTORE_SUCCESS_NOTICE =
  SETTINGS_RESTORE_SUCCESS_NOTICE;
export const SETTINGS_STATUS_RESTORE_FAILURE_NOTICE =
  "恢复默认失败，已保留原设置";
export const SETTINGS_PLACEHOLDER_TRAILING = "待接入";

export const SETTINGS_GROUPS: readonly SettingsGroupDefinition[] =
  Object.freeze([
    Object.freeze({
      id: "sound",
      label: "声音",
      note: null,
      rows: Object.freeze([
        Object.freeze({
          id: "music",
          group: "sound",
          kind: "toggle",
          label: "背景音乐",
          stateId: "SCR10-ST01",
        }),
        Object.freeze({
          id: "sfx",
          group: "sound",
          kind: "toggle",
          label: "音效",
          stateId: "SCR10-ST01",
        }),
      ]),
    }),
    Object.freeze({
      id: "feedback",
      label: "反馈",
      note: null,
      rows: Object.freeze([
        Object.freeze({
          id: "vibration",
          group: "feedback",
          kind: "toggle",
          label: "震动",
          stateId: "SCR10-ST01",
        }),
      ]),
    }),
    Object.freeze({
      id: "display",
      label: "画面",
      note: null,
      rows: Object.freeze([
        Object.freeze({
          id: "motion",
          group: "display",
          kind: "segmented",
          label: "动效",
          stateId: "SCR10-ST04",
        }),
      ]),
    }),
    Object.freeze({
      id: "readability",
      label: "可读性",
      note: null,
      rows: Object.freeze([
        Object.freeze({
          id: "large_text",
          group: "readability",
          kind: "toggle",
          label: "大字牌",
          stateId: "SCR10-ST04",
        }),
        Object.freeze({
          id: "high_contrast",
          group: "readability",
          kind: "toggle",
          label: "高对比",
          stateId: "SCR10-ST04",
        }),
      ]),
    }),
    Object.freeze({
      id: "help",
      label: "帮助与提示",
      note: null,
      rows: Object.freeze([
        Object.freeze({
          id: "customer_service",
          group: "help",
          kind: "action",
          label: "联系客服",
          stateId: "SCR10-ST05",
        }),
        Object.freeze({
          id: "agreement",
          group: "help",
          kind: "action",
          label: "用户协议 / 隐私政策",
          stateId: "SCR10-ST05",
        }),
      ]),
    }),
    Object.freeze({
      id: "other",
      label: "其他",
      note: null,
      rows: Object.freeze([
        Object.freeze({
          id: "version",
          group: "other",
          kind: "info",
          label: "版本",
          stateId: "SCR10-ST01",
        }),
        Object.freeze({
          id: "feedback",
          group: "other",
          kind: "action",
          label: "意见反馈",
          stateId: "SCR10-ST01",
        }),
        Object.freeze({
          id: "profile",
          group: "other",
          kind: "action",
          label: "个人信息 / 隐私",
          stateId: "SCR10-ST01",
        }),
        Object.freeze({
          id: "restore_defaults",
          group: "other",
          kind: "action",
          label: "恢复默认",
          stateId: "SCR10-ST04",
        }),
      ]),
    }),
  ]);

export const SETTINGS_ROW_ORDER: readonly SettingsRowId[] = (() => {
  const order: SettingsRowId[] = [];
  for (const group of SETTINGS_GROUPS) {
    for (const row of group.rows) {
      order.push(row.id);
    }
  }
  return Object.freeze(order);
})();

export function getSettingsRowDefinition(
  id: SettingsRowId,
): SettingsRowDefinition {
  for (const group of SETTINGS_GROUPS) {
    for (const row of group.rows) {
      if (row.id === id) return row;
    }
  }
  throw new RangeError(`unknown settings row: ${id}`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireBoolean(
  record: Record<string, unknown>,
  key: SettingsPreferenceKey,
): boolean {
  const value = record[key];
  if (typeof value !== "boolean") {
    throw new TypeError(`settings.${key} must be a boolean`);
  }
  return value;
}

export function readSettingsPreferences(
  settings: Partial<SaveSettings> | null | undefined,
): SettingsPreferences {
  const source = isRecord(settings)
    ? (settings as Record<string, unknown>)
    : {};
  return Object.freeze({
    music:
      typeof source.music === "boolean"
        ? source.music
        : DEFAULT_SETTINGS_PREFERENCES.music,
    sfx:
      typeof source.sfx === "boolean"
        ? source.sfx
        : DEFAULT_SETTINGS_PREFERENCES.sfx,
    vibration:
      typeof source.vibration === "boolean"
        ? source.vibration
        : DEFAULT_SETTINGS_PREFERENCES.vibration,
    reduced_effects:
      typeof source.reduced_effects === "boolean"
        ? source.reduced_effects
        : DEFAULT_SETTINGS_PREFERENCES.reduced_effects,
    large_text:
      typeof source.large_text === "boolean"
        ? source.large_text
        : DEFAULT_SETTINGS_PREFERENCES.large_text,
    high_contrast:
      typeof source.high_contrast === "boolean"
        ? source.high_contrast
        : DEFAULT_SETTINGS_PREFERENCES.high_contrast,
  });
}

export function readSettingsPreferencesStrict(
  settings: SaveSettings,
): SettingsPreferences {
  if (!isRecord(settings)) {
    throw new TypeError("settings must be an object");
  }
  return Object.freeze({
    music: requireBoolean(settings as unknown as Record<string, unknown>, "music"),
    sfx: requireBoolean(settings as unknown as Record<string, unknown>, "sfx"),
    vibration: requireBoolean(
      settings as unknown as Record<string, unknown>,
      "vibration",
    ),
    reduced_effects: requireBoolean(
      settings as unknown as Record<string, unknown>,
      "reduced_effects",
    ),
    large_text: requireBoolean(
      settings as unknown as Record<string, unknown>,
      "large_text",
    ),
    high_contrast: requireBoolean(
      settings as unknown as Record<string, unknown>,
      "high_contrast",
    ),
  });
}

export function preferencesEqual(
  a: SettingsPreferences,
  b: SettingsPreferences,
): boolean {
  return SETTINGS_PREFERENCE_KEYS.every((key) => a[key] === b[key]);
}

export function isDefaultPreferences(prefs: SettingsPreferences): boolean {
  return preferencesEqual(prefs, DEFAULT_SETTINGS_PREFERENCES);
}

export function setPreferenceValue(
  prefs: SettingsPreferences,
  key: SettingsPreferenceKey,
  value: boolean,
): SettingsPreferences {
  if (!SETTINGS_PREFERENCE_KEYS.includes(key)) {
    throw new RangeError(`unknown settings preference key: ${String(key)}`);
  }
  return Object.freeze({ ...prefs, [key]: value === true });
}

export function updatePreferenceInSaveData(
  data: SaveData,
  key: SettingsPreferenceKey,
  value: boolean,
): void {
  if (!SETTINGS_PREFERENCE_KEYS.includes(key)) {
    throw new RangeError(`unknown settings preference key: ${String(key)}`);
  }
  data.settings[key] = value === true;
}

export function resetPreferencesInSaveData(data: SaveData): void {
  for (const key of SETTINGS_PREFERENCE_KEYS) {
    data.settings[key] = DEFAULT_SETTINGS_PREFERENCES[key];
  }
}

export interface SettingsStoreFailure {
  readonly ok: false;
  readonly code: string;
  readonly message: string;
}

export interface SettingsStoreSuccess {
  readonly ok: true;
  readonly value: {
    readonly save: SaveData;
  };
}

export type SettingsStoreUpdateResult =
  | SettingsStoreSuccess
  | SettingsStoreFailure;

export interface SettingsStoreLike {
  load?(): {
    readonly ok: boolean;
    readonly code?: string;
    readonly message?: string;
    readonly value?: unknown;
  };
  getState(): { readonly save: SaveData } | null;
  update(mutator: (draft: SaveData) => void): SettingsStoreUpdateResult;
}

export interface SettingsDegradeRecord {
  readonly capability: "storage" | "audio" | "vibration";
  readonly operation: string;
  readonly code: string;
  readonly message: string;
  readonly at: number;
}

export interface SettingsCommitOptions {
  readonly now?: () => number;
}

export interface SettingsCommitSuccess {
  readonly ok: true;
  readonly preferences: SettingsPreferences;
  readonly save: SaveData;
  readonly changed: boolean;
}

export interface SettingsCommitFailure {
  readonly ok: false;
  readonly code: string;
  readonly message: string;
  readonly degrade: SettingsDegradeRecord;
}

export type SettingsCommitResult =
  | SettingsCommitSuccess
  | SettingsCommitFailure;

function failureResult(
  operation: string,
  code: string,
  message: string,
  now: () => number,
): SettingsCommitFailure {
  return Object.freeze({
    ok: false,
    code,
    message,
    degrade: Object.freeze({
      capability: "storage" as const,
      operation,
      code,
      message,
      at: now(),
    }),
  });
}

export function commitPreferenceChange(
  store: SettingsStoreLike | null | undefined,
  current: SettingsPreferences,
  key: SettingsPreferenceKey,
  value: boolean,
  options: SettingsCommitOptions = {},
): SettingsCommitResult {
  const now = options.now ?? Date.now;
  const next = setPreferenceValue(current, key, value);
  if (preferencesEqual(next, current)) {
    const state = store?.getState() ?? null;
    if (state) {
      return Object.freeze({
        ok: true,
        preferences: next,
        save: state.save,
        changed: false,
      });
    }
    return failureResult(
      `settings.${key}`,
      "storage_unavailable",
      "本地存档暂不可写，设置仅在本次运行内生效",
      now,
    );
  }
  if (!store) {
    return failureResult(
      `settings.${key}`,
      "storage_unavailable",
      "本地存档暂不可写，设置仅在本次运行内生效",
      now,
    );
  }
  let updated: SettingsStoreUpdateResult;
  try {
    updated = store.update((draft) => {
      updatePreferenceInSaveData(draft, key, value);
    });
  } catch (error) {
    return failureResult(
      `settings.${key}`,
      "update_threw",
      error instanceof Error ? error.message : String(error),
      now,
    );
  }
  if (!updated.ok) {
    return failureResult(
      `settings.${key}`,
      updated.code ?? "storage_failed",
      updated.message,
      now,
    );
  }
  return Object.freeze({
    ok: true,
    preferences: readSettingsPreferencesStrict(updated.value.save.settings),
    save: updated.value.save,
    changed: true,
  });
}

export function commitRestoreDefaultPreferences(
  store: SettingsStoreLike | null | undefined,
  options: SettingsCommitOptions = {},
): SettingsCommitResult {
  const now = options.now ?? Date.now;
  if (!store) {
    return failureResult(
      "settings.restore_defaults",
      "storage_unavailable",
      "本地存档暂不可写，恢复默认仅在本次运行内生效",
      now,
    );
  }
  let updated: SettingsStoreUpdateResult;
  try {
    updated = store.update((draft) => {
      resetPreferencesInSaveData(draft);
    });
  } catch (error) {
    return failureResult(
      "settings.restore_defaults",
      "update_threw",
      error instanceof Error ? error.message : String(error),
      now,
    );
  }
  if (!updated.ok) {
    return failureResult(
      "settings.restore_defaults",
      updated.code ?? "storage_failed",
      updated.message,
      now,
    );
  }
  return Object.freeze({
    ok: true,
    preferences: readSettingsPreferencesStrict(updated.value.save.settings),
    save: updated.value.save,
    changed: true,
  });
}
