import barracksRows from "../../../config/generated/tables/barracks.json" with { type: "json" };
import unitRows from "../../../config/generated/tables/units.json" with { type: "json" };
import { canonicalDigest } from "../replay/canonical.ts";

export const SAVE_FORMAT = "czdjs.save" as const;
export const SAVE_SCHEMA_VERSION = 4 as const;

const GENERATED_BARRACKS = barracksRows as readonly Record<string, unknown>[];
const GENERATED_UNITS = unitRows as readonly Record<string, unknown>[];

function generatedIntParam(key: string, fallback: number): number {
  const row = GENERATED_BARRACKS.find((entry) => entry.key === key);
  return typeof row?.value === "number" && Number.isSafeInteger(row.value)
    ? row.value
    : fallback;
}

export const SAVE_UNIT_POOL_MIN = generatedIntParam("unit_pool_min", 6);
export const SAVE_UNIT_POOL_MAX = generatedIntParam("unit_pool_max", 6);
export const SAVE_ENABLED_UNIT_IDS = Object.freeze(
  GENERATED_UNITS.filter((row) => row.enabled === true)
    .map((row) => row.id)
    .filter((id): id is string => typeof id === "string" && id.length > 0),
);
export const SAVE_DEFAULT_UNIT_POOL = Object.freeze(
  SAVE_ENABLED_UNIT_IDS.slice(0, SAVE_UNIT_POOL_MIN),
);
export const INITIAL_UNLOCKED_GENERALS = Object.freeze([
  "gen_guanyu",
  "gen_zhangfei",
  "gen_zhugeliang",
  "gen_liubei",
  "gen_zhaoyun",
  "gen_caocao",
  "gen_xiahouyuan",
  "gen_xiahoudun",
  "gen_caoren",
  "gen_simayi",
  "gen_sunquan",
  "gen_zhouyu",
  "gen_lvmeng",
  "gen_sunjian",
  "gen_sunce",
] as const);

export const SAVE_SLOT_KEYS = Object.freeze({
  a: "czdjs.save.slot.a",
  b: "czdjs.save.slot.b",
});

export type SaveSlot = keyof typeof SAVE_SLOT_KEYS;

export interface SavePlayerProfile {
  player_id: string;
  nickname: string;
  avatar_id: string;
  created_at: string;
}

export interface SaveEquipment {
  weapon: string | null;
  armor: string | null;
}

export interface SaveUnlocked {
  generals: string[];
  weapons: string[];
  armors: string[];
}

export interface SaveLoadout {
  selected_generals: string[];
  equipment_by_general: Record<string, SaveEquipment>;
  unit_pool: string[];
}

export interface SaveSettings {
  music: boolean;
  sfx: boolean;
  vibration: boolean;
  reduced_effects: boolean;
  large_text: boolean;
  high_contrast: boolean;
  help_seen: boolean;
  version: string;
  feedback: string;
}

export interface SaveMeta {
  matches_played: number;
  wins: number;
}

export interface SaveFlags {
  first_win_rewarded: boolean;
}

export interface SaveTeaching {
  completed_steps: number[];
  completed: boolean;
}

export interface SaveProgression {
  unit_stars: Record<string, number>;
  general_stars: Record<string, number>;
  tokens: number;
}

export interface SaveData {
  save_version: number;
  player_profile: SavePlayerProfile;
  fragments: Record<string, number>;
  unlocked: SaveUnlocked;
  loadout: SaveLoadout;
  settings: SaveSettings;
  meta: SaveMeta;
  flags: SaveFlags;
  teaching: SaveTeaching;
  progression: SaveProgression;
}

export interface SaveEnvelope {
  readonly format: typeof SAVE_FORMAT;
  readonly config_version: string;
  readonly generation: number;
  readonly digest: string;
  readonly data: SaveData;
  readonly settled_match_ids: readonly string[];
}

export interface CreateDefaultSaveOptions {
  readonly playerId?: string;
  readonly nickname?: string;
  readonly createdAt?: string;
  readonly random?: () => number;
}

export interface SaveInspectionSuccess {
  readonly state: "valid";
  readonly envelope: SaveEnvelope;
  readonly migratedFrom: number | null;
}

export interface SaveInspectionFutureVersion {
  readonly state: "future_version";
  readonly foundVersion: number;
  readonly message: string;
}

export interface SaveInspectionCorrupt {
  readonly state: "corrupt";
  readonly reason: "parse" | "shape" | "digest" | "schema" | "migration_failed";
  readonly message: string;
}

export type SaveInspection =
  | SaveInspectionSuccess
  | SaveInspectionFutureVersion
  | SaveInspectionCorrupt;

export type SaveMigration = (data: unknown, fromVersion: number) => unknown;
export type SaveMigrationTable = Readonly<Record<number, SaveMigration>>;

function normalizeUnitPoolForV4(value: unknown): string[] {
  const chosen: string[] = [];
  if (Array.isArray(value)) {
    for (const raw of value) {
      if (
        typeof raw === "string" &&
        SAVE_ENABLED_UNIT_IDS.includes(raw) &&
        !chosen.includes(raw)
      ) {
        chosen.push(raw);
      }
    }
  }
  const ordered = SAVE_ENABLED_UNIT_IDS.filter((id) => chosen.includes(id));
  for (const id of SAVE_ENABLED_UNIT_IDS) {
    if (ordered.length >= SAVE_UNIT_POOL_MIN) break;
    if (!ordered.includes(id)) ordered.push(id);
  }
  return ordered.slice(0, SAVE_UNIT_POOL_MAX);
}

const DEFAULT_MIGRATIONS: SaveMigrationTable = Object.freeze({
  1: (data) => {
    if (!isRecord(data)) return data;
    return {
      ...data,
      save_version: 2,
      progression: {
        unit_stars: {},
        general_stars: {},
        tokens: 0,
      },
    };
  },
  2: (data) => {
    if (!isRecord(data)) return data;
    return {
      ...data,
      save_version: 3,
      loadout: isRecord(data.loadout)
        ? { ...data.loadout, unit_pool: [] }
        : data.loadout,
    };
  },
  3: (data) => {
    if (!isRecord(data)) return data;
    return {
      ...data,
      save_version: 4,
      loadout: isRecord(data.loadout)
        ? {
            ...data.loadout,
            unit_pool: normalizeUnitPoolForV4(data.loadout.unit_pool),
          }
        : data.loadout,
    };
  },
});

export class SaveValidationError extends Error {
  readonly path: string;

  constructor(message: string, path: string) {
    super(`${message} at ${path}`);
    this.name = "SaveValidationError";
    this.path = path;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function assertRecord(value: unknown, path: string): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new SaveValidationError("must be a plain object", path);
  }
  return value;
}

function assertExactKeys(
  record: Record<string, unknown>,
  expected: readonly string[],
  path: string,
): void {
  const keys = Object.keys(record);
  for (const key of keys) {
    if (!expected.includes(key)) {
      throw new SaveValidationError("unexpected field", `${path}.${key}`);
    }
  }
  for (const key of expected) {
    if (!Object.prototype.hasOwnProperty.call(record, key)) {
      throw new SaveValidationError("missing field", `${path}.${key}`);
    }
  }
}

function assertString(value: unknown, path: string): string {
  if (typeof value !== "string") {
    throw new SaveValidationError("must be a string", path);
  }
  return value;
}

function assertNonEmptyString(value: unknown, path: string): string {
  const text = assertString(value, path);
  if (text.length === 0) {
    throw new SaveValidationError("must not be empty", path);
  }
  return text;
}

function assertBoolean(value: unknown, path: string): boolean {
  if (typeof value !== "boolean") {
    throw new SaveValidationError("must be a boolean", path);
  }
  return value;
}

function assertNonNegativeInteger(value: unknown, path: string): number {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < 0
  ) {
    throw new SaveValidationError(
      "must be a non-negative safe integer",
      path,
    );
  }
  return value;
}

function assertPositiveInteger(value: unknown, path: string): number {
  const number = assertNonNegativeInteger(value, path);
  if (number === 0) {
    throw new SaveValidationError("must be a positive integer", path);
  }
  return number;
}

function assertStringArray(value: unknown, path: string): string[] {
  if (!Array.isArray(value)) {
    throw new SaveValidationError("must be an array", path);
  }
  return value.map((entry, index) =>
    assertNonEmptyString(entry, `${path}[${index}]`),
  );
}

function assertDistinctStrings(value: unknown, path: string): string[] {
  const result = assertStringArray(value, path);
  const seen = new Set<string>();
  for (const entry of result) {
    if (seen.has(entry)) {
      throw new SaveValidationError("duplicate entry", path);
    }
    seen.add(entry);
  }
  return result;
}

function validateEquipment(value: unknown, path: string): SaveEquipment {
  const record = assertRecord(value, path);
  assertExactKeys(record, ["weapon", "armor"], path);
  for (const key of ["weapon", "armor"] as const) {
    const slot = record[key];
    if (slot !== null && (typeof slot !== "string" || slot.length === 0)) {
      throw new SaveValidationError(
        "must be null or a non-empty string",
        `${path}.${key}`,
      );
    }
  }
  return record as unknown as SaveEquipment;
}

export function validateSaveData(value: unknown): SaveData {
  const record = assertRecord(value, "$.data");
  assertExactKeys(
    record,
    [
      "save_version",
      "player_profile",
      "fragments",
      "unlocked",
      "loadout",
      "settings",
      "meta",
      "flags",
      "teaching",
      "progression",
    ],
    "$.data",
  );

  const version = assertPositiveInteger(record.save_version, "$.data.save_version");
  if (version !== SAVE_SCHEMA_VERSION) {
    throw new SaveValidationError(
      `unsupported save_version ${version}`,
      "$.data.save_version",
    );
  }

  const profile = assertRecord(record.player_profile, "$.data.player_profile");
  assertExactKeys(
    profile,
    ["player_id", "nickname", "avatar_id", "created_at"],
    "$.data.player_profile",
  );
  const nickname = assertString(profile.nickname, "$.data.player_profile.nickname");
  const nicknameLength = Array.from(nickname).length;
  if (nicknameLength < 2 || nicknameLength > 12) {
    throw new SaveValidationError(
      "nickname must be 2-12 characters",
      "$.data.player_profile.nickname",
    );
  }
  assertNonEmptyString(profile.player_id, "$.data.player_profile.player_id");
  assertNonEmptyString(profile.avatar_id, "$.data.player_profile.avatar_id");
  assertString(profile.created_at, "$.data.player_profile.created_at");

  const fragmentsRecord = assertRecord(record.fragments, "$.data.fragments");
  const fragments: Record<string, number> = {};
  for (const key of Object.keys(fragmentsRecord)) {
    assertNonEmptyString(key, "$.data.fragments key");
    fragments[key] = assertNonNegativeInteger(
      fragmentsRecord[key],
      `$.data.fragments.${key}`,
    );
  }

  const unlocked = assertRecord(record.unlocked, "$.data.unlocked");
  assertExactKeys(
    unlocked,
    ["generals", "weapons", "armors"],
    "$.data.unlocked",
  );
  assertDistinctStrings(unlocked.generals, "$.data.unlocked.generals");
  assertDistinctStrings(unlocked.weapons, "$.data.unlocked.weapons");
  assertDistinctStrings(unlocked.armors, "$.data.unlocked.armors");

  const loadout = assertRecord(record.loadout, "$.data.loadout");
  assertExactKeys(
    loadout,
    ["selected_generals", "equipment_by_general", "unit_pool"],
    "$.data.loadout",
  );
  assertDistinctStrings(
    loadout.selected_generals,
    "$.data.loadout.selected_generals",
  );
  if (!Array.isArray(loadout.unit_pool)) {
    throw new SaveValidationError(
      "must be an array",
      "$.data.loadout.unit_pool",
    );
  }
  const unitPool = assertDistinctStrings(
    loadout.unit_pool,
    "$.data.loadout.unit_pool",
  );
  if (unitPool.length < SAVE_UNIT_POOL_MIN || unitPool.length > SAVE_UNIT_POOL_MAX) {
    throw new SaveValidationError(
      SAVE_UNIT_POOL_MIN === SAVE_UNIT_POOL_MAX
        ? `unit_pool must contain exactly ${SAVE_UNIT_POOL_MIN} unit ids`
        : `unit_pool must contain ${SAVE_UNIT_POOL_MIN}-${SAVE_UNIT_POOL_MAX} unit ids`,
      "$.data.loadout.unit_pool",
    );
  }
  const knownUnits = new Set(SAVE_ENABLED_UNIT_IDS);
  for (let index = 0; index < unitPool.length; index += 1) {
    if (!knownUnits.has(unitPool[index])) {
      throw new SaveValidationError(
        `unknown or disabled unit id: ${unitPool[index]}`,
        `$.data.loadout.unit_pool[${index}]`,
      );
    }
  }
  const equipmentRecord = assertRecord(
    loadout.equipment_by_general,
    "$.data.loadout.equipment_by_general",
  );
  for (const key of Object.keys(equipmentRecord)) {
    assertNonEmptyString(key, "$.data.loadout.equipment_by_general key");
    validateEquipment(
      equipmentRecord[key],
      `$.data.loadout.equipment_by_general.${key}`,
    );
  }

  const settings = assertRecord(record.settings, "$.data.settings");
  assertExactKeys(
    settings,
    [
      "music",
      "sfx",
      "vibration",
      "reduced_effects",
      "large_text",
      "high_contrast",
      "help_seen",
      "version",
      "feedback",
    ],
    "$.data.settings",
  );
  assertBoolean(settings.music, "$.data.settings.music");
  assertBoolean(settings.sfx, "$.data.settings.sfx");
  assertBoolean(settings.vibration, "$.data.settings.vibration");
  assertBoolean(settings.reduced_effects, "$.data.settings.reduced_effects");
  assertBoolean(settings.large_text, "$.data.settings.large_text");
  assertBoolean(settings.high_contrast, "$.data.settings.high_contrast");
  assertBoolean(settings.help_seen, "$.data.settings.help_seen");
  assertNonEmptyString(settings.version, "$.data.settings.version");
  assertString(settings.feedback, "$.data.settings.feedback");

  const meta = assertRecord(record.meta, "$.data.meta");
  assertExactKeys(meta, ["matches_played", "wins"], "$.data.meta");
  assertNonNegativeInteger(meta.matches_played, "$.data.meta.matches_played");
  assertNonNegativeInteger(meta.wins, "$.data.meta.wins");

  const flags = assertRecord(record.flags, "$.data.flags");
  assertExactKeys(flags, ["first_win_rewarded"], "$.data.flags");
  assertBoolean(flags.first_win_rewarded, "$.data.flags.first_win_rewarded");

  const teaching = assertRecord(record.teaching, "$.data.teaching");
  assertExactKeys(teaching, ["completed_steps", "completed"], "$.data.teaching");
  if (!Array.isArray(teaching.completed_steps)) {
    throw new SaveValidationError(
      "must be an array",
      "$.data.teaching.completed_steps",
    );
  }
  const stepsSeen = new Set<number>();
  teaching.completed_steps.forEach((step, index) => {
    const number = assertNonNegativeInteger(
      step,
      `$.data.teaching.completed_steps[${index}]`,
    );
    if (stepsSeen.has(number)) {
      throw new SaveValidationError(
        "duplicate step",
        "$.data.teaching.completed_steps",
      );
    }
    stepsSeen.add(number);
  });
  assertBoolean(teaching.completed, "$.data.teaching.completed");

  const progression = assertRecord(record.progression, "$.data.progression");
  assertExactKeys(
    progression,
    ["unit_stars", "general_stars", "tokens"],
    "$.data.progression",
  );
  const validateStarMap = (value: unknown, path: string): void => {
    const map = assertRecord(value, path);
    for (const key of Object.keys(map)) {
      assertNonEmptyString(key, `${path} key`);
      const star = assertNonNegativeInteger(map[key], `${path}.${key}`);
      if (star > 5) {
        throw new SaveValidationError("star must be in [0, 5]", `${path}.${key}`);
      }
    }
  };
  validateStarMap(progression.unit_stars, "$.data.progression.unit_stars");
  validateStarMap(progression.general_stars, "$.data.progression.general_stars");
  assertNonNegativeInteger(progression.tokens, "$.data.progression.tokens");

  return record as unknown as SaveData;
}

function randomUuid(random: () => number): string {
  let output = "";
  for (let index = 0; index < 36; index += 1) {
    if (index === 8 || index === 13 || index === 18 || index === 23) {
      output += "-";
    } else if (index === 14) {
      output += "4";
    } else if (index === 19) {
      output += "89ab".charAt(Math.floor(random() * 4) % 4);
    } else {
      output += "0123456789abcdef".charAt(
        Math.floor(random() * 16) % 16,
      );
    }
  }
  return output;
}

function randomNickname(random: () => number): string {
  let digits = "";
  for (let index = 0; index < 4; index += 1) {
    digits += String(Math.floor(random() * 10) % 10);
  }
  return `主公${digits}`;
}

export function createDefaultSave(
  options: CreateDefaultSaveOptions = {},
): SaveData {
  const random = options.random ?? Math.random;
  const playerId =
    options.playerId ?? `local_${randomUuid(random)}`;
  const nickname = options.nickname ?? randomNickname(random);
  const createdAt = options.createdAt ?? "";
  return {
    save_version: SAVE_SCHEMA_VERSION,
    player_profile: {
      player_id: playerId,
      nickname,
      avatar_id: "avatar_default",
      created_at: createdAt,
    },
    fragments: {},
    unlocked: {
      generals: [...INITIAL_UNLOCKED_GENERALS],
      weapons: [],
      armors: [],
    },
    loadout: {
      selected_generals: ["gen_guanyu"],
      equipment_by_general: {
        gen_guanyu: { weapon: null, armor: null },
      },
      unit_pool: [...SAVE_DEFAULT_UNIT_POOL],
    },
    settings: {
      music: true,
      sfx: true,
      vibration: true,
      reduced_effects: false,
      large_text: false,
      high_contrast: false,
      help_seen: false,
      version: "v2.0",
      feedback: "",
    },
    meta: {
      matches_played: 0,
      wins: 0,
    },
    flags: {
      first_win_rewarded: false,
    },
    teaching: {
      completed_steps: [],
      completed: false,
    },
    progression: {
      unit_stars: {},
      general_stars: {},
      tokens: 0,
    },
  };
}

export function cloneSaveData(data: SaveData): SaveData {
  return JSON.parse(JSON.stringify(data)) as SaveData;
}

function validateSettledMatchIds(value: unknown): string[] {
  return assertDistinctStrings(value, "$.settled_match_ids");
}

function digestInput(
  format: unknown,
  configVersion: unknown,
  generation: unknown,
  data: unknown,
  settledMatchIds: unknown,
): unknown {
  return {
    format,
    config_version: configVersion,
    generation,
    data,
    settled_match_ids: settledMatchIds,
  };
}

export function computeEnvelopeDigest(
  envelope: Omit<SaveEnvelope, "digest">,
): string {
  return canonicalDigest(
    digestInput(
      envelope.format,
      envelope.config_version,
      envelope.generation,
      envelope.data,
      envelope.settled_match_ids,
    ),
  );
}

export function sealEnvelope(
  configVersion: string,
  generation: number,
  data: SaveData,
  settledMatchIds: readonly string[],
): SaveEnvelope {
  assertNonEmptyString(configVersion, "configVersion");
  assertPositiveInteger(generation, "generation");
  const validated = validateSaveData(data);
  const settled = validateSettledMatchIds([...settledMatchIds]);
  const unsigned: Omit<SaveEnvelope, "digest"> = {
    format: SAVE_FORMAT,
    config_version: configVersion,
    generation,
    data: validated,
    settled_match_ids: settled,
  };
  return {
    ...unsigned,
    digest: computeEnvelopeDigest(unsigned),
  };
}

export function serializeEnvelope(envelope: SaveEnvelope): string {
  return JSON.stringify(envelope);
}

export function migrateSaveData(
  data: unknown,
  fromVersion: number,
  migrations: SaveMigrationTable = DEFAULT_MIGRATIONS,
):
  | { ok: true; data: SaveData; migratedFrom: number | null }
  | { ok: false; message: string } {
  let version = fromVersion;
  let current = data;
  const migratedFrom = fromVersion === SAVE_SCHEMA_VERSION ? null : fromVersion;
  const mergedMigrations: SaveMigrationTable = { ...DEFAULT_MIGRATIONS, ...migrations };
  try {
    while (version < SAVE_SCHEMA_VERSION) {
      const migrate = mergedMigrations[version];
      if (typeof migrate !== "function") {
        return {
          ok: false,
          message: `missing migration from save_version ${version}`,
        };
      }
      current = migrate(current, version);
      version += 1;
    }
    const validated = validateSaveData(current);
    return { ok: true, data: validated, migratedFrom };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, message };
  }
}

function corrupt(
  reason: SaveInspectionCorrupt["reason"],
  message: string,
): SaveInspectionCorrupt {
  return { state: "corrupt", reason, message };
}

export function inspectRawSave(
  raw: string,
  migrations: SaveMigrationTable = DEFAULT_MIGRATIONS,
): SaveInspection {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return corrupt("parse", "save payload is not valid JSON");
  }
  if (!isRecord(parsed)) {
    return corrupt("shape", "save envelope must be an object");
  }
  try {
    assertExactKeys(
      parsed,
      [
        "format",
        "config_version",
        "generation",
        "digest",
        "data",
        "settled_match_ids",
      ],
      "$",
    );
    if (parsed.format !== SAVE_FORMAT) {
      return corrupt("shape", "unsupported save format");
    }
    assertNonEmptyString(parsed.config_version, "$.config_version");
    assertPositiveInteger(parsed.generation, "$.generation");
    const digest = assertNonEmptyString(parsed.digest, "$.digest");
    if (!/^[0-9a-f]{64}$/.test(digest)) {
      return corrupt("digest", "save digest must be sha256 hex");
    }
    validateSettledMatchIds(parsed.settled_match_ids);
    const data = assertRecord(parsed.data, "$.data");
    const saveVersion = assertNonNegativeInteger(
      data.save_version,
      "$.data.save_version",
    );
    if (saveVersion > SAVE_SCHEMA_VERSION) {
      return {
        state: "future_version",
        foundVersion: saveVersion,
        message: `save_version ${saveVersion} is newer than supported ${SAVE_SCHEMA_VERSION}`,
      };
    }
    const unsigned = {
      format: SAVE_FORMAT,
      config_version: parsed.config_version as string,
      generation: parsed.generation as number,
      data: parsed.data,
      settled_match_ids: parsed.settled_match_ids as string[],
    };
    const expectedDigest = canonicalDigest(
      digestInput(
        unsigned.format,
        unsigned.config_version,
        unsigned.generation,
        unsigned.data,
        unsigned.settled_match_ids,
      ),
    );
    if (expectedDigest !== digest) {
      return corrupt("digest", "save digest does not match contents");
    }
    const migrated = migrateSaveData(data, saveVersion, migrations);
    if (!migrated.ok) {
      return corrupt(
        saveVersion < SAVE_SCHEMA_VERSION ? "migration_failed" : "schema",
        migrated.message,
      );
    }
    const envelope: SaveEnvelope = {
      format: SAVE_FORMAT,
      config_version: parsed.config_version as string,
      generation: parsed.generation as number,
      digest,
      data: migrated.data,
      settled_match_ids: parsed.settled_match_ids as string[],
    };
    return {
      state: "valid",
      envelope,
      migratedFrom: migrated.migratedFrom,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return corrupt("schema", message);
  }
}
