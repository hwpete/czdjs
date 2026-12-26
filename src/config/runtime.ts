export type ConfigLoadErrorCode =
  | "invalid_shape"
  | "version_mismatch"
  | "digest_mismatch"
  | "missing_table"
  | "dangling_reference"
  | "disabled_reference"
  | "duplicate_key";

export interface ConfigLoadSuccess {
  readonly ok: true;
  readonly value: {
    readonly configVersion: string;
    readonly contentDigest: string;
    readonly tables: Readonly<Record<string, readonly Record<string, unknown>[]>>;
    readonly unconfirmed: unknown;
  };
}

export interface ConfigLoadFailure {
  readonly ok: false;
  readonly code: ConfigLoadErrorCode;
  readonly message: string;
}

export type ConfigLoadResult = ConfigLoadSuccess | ConfigLoadFailure;

interface RuntimeTableRef {
  readonly path: string;
  readonly rows: number;
  readonly bytes: number;
  readonly sha256: string;
}

interface RuntimeDescription {
  readonly schemaVersion: 1;
  readonly status: "ready";
  readonly configVersion: string;
  readonly contentDigest: string;
  readonly manifest: string;
  readonly manifestSha256: string;
  readonly tables: Record<string, RuntimeTableRef>;
  readonly unconfirmed?: {
    readonly path: string;
    readonly bytes: number;
    readonly sha256: string;
  };
}

interface ManifestDescription {
  readonly schemaVersion: 1;
  readonly configVersion: string;
  readonly contentDigest: string;
  readonly tables: Record<
    string,
    {
      readonly json: string;
      readonly runtimeRows: number;
      readonly jsonBytes: number;
      readonly jsonSha256: string;
    }
  >;
  readonly unconfirmed?: {
    readonly path: string;
    readonly bytes: number;
    readonly sha256: string;
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isHexDigest(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{64}$/.test(value);
}

function fail(code: ConfigLoadErrorCode, message: string): ConfigLoadFailure {
  return { ok: false, code, message };
}

function readRuntime(value: unknown): RuntimeDescription | ConfigLoadFailure {
  if (!isRecord(value)) {
    return fail("invalid_shape", "runtime config must be an object");
  }
  if (value.schemaVersion !== 1) {
    return fail("invalid_shape", "runtime.schemaVersion must be 1");
  }
  if (value.status !== "ready") {
    return fail("invalid_shape", "runtime.status must be ready");
  }
  if (typeof value.configVersion !== "string" || value.configVersion.length === 0) {
    return fail("invalid_shape", "runtime.configVersion must be a non-empty string");
  }
  if (!isHexDigest(value.contentDigest)) {
    return fail("invalid_shape", "runtime.contentDigest must be a sha256 hex digest");
  }
  if (typeof value.manifest !== "string" || value.manifest.length === 0) {
    return fail("invalid_shape", "runtime.manifest must be a path string");
  }
  if (!isHexDigest(value.manifestSha256)) {
    return fail("invalid_shape", "runtime.manifestSha256 must be a sha256 hex digest");
  }
  if (!isRecord(value.tables)) {
    return fail("invalid_shape", "runtime.tables must be an object");
  }
  const tables: Record<string, RuntimeTableRef> = {};
  for (const [name, ref] of Object.entries(value.tables)) {
    if (!isRecord(ref)) {
      return fail("invalid_shape", `runtime.tables.${name} must be an object`);
    }
    if (
      typeof ref.path !== "string" ||
      typeof ref.rows !== "number" ||
      !Number.isInteger(ref.rows) ||
      ref.rows < 0 ||
      typeof ref.bytes !== "number" ||
      !isHexDigest(ref.sha256)
    ) {
      return fail("invalid_shape", `runtime.tables.${name} has invalid reference fields`);
    }
    tables[name] = {
      path: ref.path,
      rows: ref.rows,
      bytes: ref.bytes,
      sha256: ref.sha256,
    };
  }
  let unconfirmed: RuntimeDescription["unconfirmed"];
  if (value.unconfirmed !== undefined) {
    if (!isRecord(value.unconfirmed)) {
      return fail("invalid_shape", "runtime.unconfirmed must be an object");
    }
    const { path: unconfirmedPath, bytes, sha256 } = value.unconfirmed;
    if (
      typeof unconfirmedPath !== "string" ||
      typeof bytes !== "number" ||
      !isHexDigest(sha256)
    ) {
      return fail("invalid_shape", "runtime.unconfirmed has invalid fields");
    }
    unconfirmed = { path: unconfirmedPath, bytes, sha256 };
  }
  return {
    schemaVersion: 1,
    status: "ready",
    configVersion: value.configVersion,
    contentDigest: value.contentDigest,
    manifest: value.manifest,
    manifestSha256: value.manifestSha256,
    tables,
    ...(unconfirmed ? { unconfirmed } : {}),
  };
}

function readManifest(value: unknown): ManifestDescription | ConfigLoadFailure {
  if (!isRecord(value)) {
    return fail("invalid_shape", "manifest must be an object");
  }
  if (value.schemaVersion !== 1) {
    return fail("invalid_shape", "manifest.schemaVersion must be 1");
  }
  if (typeof value.configVersion !== "string" || value.configVersion.length === 0) {
    return fail("invalid_shape", "manifest.configVersion must be a non-empty string");
  }
  if (!isHexDigest(value.contentDigest)) {
    return fail("invalid_shape", "manifest.contentDigest must be a sha256 hex digest");
  }
  if (!isRecord(value.tables)) {
    return fail("invalid_shape", "manifest.tables must be an object");
  }
  const tables: ManifestDescription["tables"] = {};
  for (const [name, entry] of Object.entries(value.tables)) {
    if (!isRecord(entry)) {
      return fail("invalid_shape", `manifest.tables.${name} must be an object`);
    }
    const {
      json,
      runtimeRows,
      jsonBytes,
      jsonSha256,
    } = entry;
    if (
      typeof json !== "string" ||
      typeof runtimeRows !== "number" ||
      !Number.isInteger(runtimeRows) ||
      runtimeRows < 0 ||
      typeof jsonBytes !== "number" ||
      !isHexDigest(jsonSha256)
    ) {
      return fail("invalid_shape", `manifest.tables.${name} has invalid fields`);
    }
    tables[name] = { json, runtimeRows, jsonBytes, jsonSha256 };
  }
  let unconfirmed: ManifestDescription["unconfirmed"];
  if (value.unconfirmed !== undefined) {
    if (!isRecord(value.unconfirmed)) {
      return fail("invalid_shape", "manifest.unconfirmed must be an object");
    }
    const { path: unconfirmedPath, bytes, sha256 } = value.unconfirmed;
    if (
      typeof unconfirmedPath !== "string" ||
      typeof bytes !== "number" ||
      !isHexDigest(sha256)
    ) {
      return fail("invalid_shape", "manifest.unconfirmed has invalid fields");
    }
    unconfirmed = { path: unconfirmedPath, bytes, sha256 };
  }
  return {
    schemaVersion: 1,
    configVersion: value.configVersion,
    contentDigest: value.contentDigest,
    tables,
    ...(unconfirmed ? { unconfirmed } : {}),
  };
}

const ENTITY_TABLES = [
  "units",
  "characters",
  "generals",
  "name_recipes",
  "formations",
  "formation_slots",
  "equipment",
  "techs",
  "drops_unlocks",
  "unit_traits",
  "unit_progression",
  "general_progression",
  "equipment_effects",
  "general_skills",
  "general_skill_effects",
  "battle_modifiers",
  "acceptance_metrics",
] as const;

const PARAM_TABLES = [
  "economy_params",
  "mode_params",
  "hex_grid",
  "occupancy",
  "pathfinding",
  "barracks",
  "map",
  "ai_params",
] as const;

export function validateLoadedConfig(input: {
  readonly runtime: unknown;
  readonly manifest: unknown;
  readonly tables: Record<string, unknown>;
  readonly unconfirmed?: unknown;
  readonly expectedConfigVersion?: string;
}): ConfigLoadResult {
  const runtimeResult = readRuntime(input.runtime);
  if ("ok" in runtimeResult) return runtimeResult;
  const runtime = runtimeResult;
  const manifestResult = readManifest(input.manifest);
  if ("ok" in manifestResult) return manifestResult;
  const manifest = manifestResult;

  if (
    input.expectedConfigVersion !== undefined &&
    runtime.configVersion !== input.expectedConfigVersion
  ) {
    return fail(
      "version_mismatch",
      `expected config_version ${input.expectedConfigVersion}, loaded ${runtime.configVersion}`,
    );
  }
  if (manifest.configVersion !== runtime.configVersion) {
    return fail(
      "version_mismatch",
      `runtime config_version ${runtime.configVersion} != manifest ${manifest.configVersion}`,
    );
  }
  if (manifest.contentDigest !== runtime.contentDigest) {
    return fail(
      "digest_mismatch",
      `runtime contentDigest ${runtime.contentDigest} != manifest ${manifest.contentDigest}`,
    );
  }
  if (runtime.unconfirmed && manifest.unconfirmed) {
    if (
      runtime.unconfirmed.path !== manifest.unconfirmed.path ||
      runtime.unconfirmed.sha256 !== manifest.unconfirmed.sha256 ||
      runtime.unconfirmed.bytes !== manifest.unconfirmed.bytes
    ) {
      return fail(
        "digest_mismatch",
        "runtime.unconfirmed and manifest.unconfirmed disagree on path/size/digest",
      );
    }
  }

  const runtimeTableNames = Object.keys(runtime.tables).sort();
  const manifestTableNames = Object.keys(manifest.tables).sort();
  if (JSON.stringify(runtimeTableNames) !== JSON.stringify(manifestTableNames)) {
    return fail(
      "missing_table",
      "runtime.tables and manifest.tables contain different table names",
    );
  }

  const tables: Record<string, readonly Record<string, unknown>[]> = {};
  for (const tableName of runtimeTableNames) {
    const ref = runtime.tables[tableName];
    const entry = manifest.tables[tableName];
    if (
      ref.path !== entry.json ||
      ref.rows !== entry.runtimeRows ||
      ref.bytes !== entry.jsonBytes ||
      ref.sha256 !== entry.jsonSha256
    ) {
      return fail(
        "digest_mismatch",
        `table ${tableName} reference differs between runtime and manifest`,
      );
    }
    const rawTable = input.tables[tableName];
    if (!Array.isArray(rawTable)) {
      return fail("missing_table", `table ${tableName} data is missing or not an array`);
    }
    if (rawTable.length !== ref.rows) {
      return fail(
        "invalid_shape",
        `table ${tableName} has ${rawTable.length} rows, manifest expected ${ref.rows}`,
      );
    }
    const rows: Record<string, unknown>[] = [];
    for (let index = 0; index < rawTable.length; index += 1) {
      const row = rawTable[index];
      if (!isRecord(row)) {
        return fail("invalid_shape", `table ${tableName} row ${index + 1} must be an object`);
      }
      rows.push(row);
    }
    tables[tableName] = rows;
  }

  for (const requiredTable of [...ENTITY_TABLES, ...PARAM_TABLES]) {
    if (!(requiredTable in tables)) {
      return fail("missing_table", `required table ${requiredTable} is missing`);
    }
  }

  const unconfirmedRecord =
    input.unconfirmed === undefined
      ? null
      : isRecord(input.unconfirmed)
        ? input.unconfirmed
        : null;
  if (input.unconfirmed !== undefined && unconfirmedRecord === null) {
    return fail("invalid_shape", "unconfirmed registry must be an object");
  }
  if (unconfirmedRecord) {
    const pending = unconfirmedRecord.pending;
    if (pending !== undefined && !Array.isArray(pending)) {
      return fail("invalid_shape", "unconfirmed.pending must be an array");
    }
    for (const item of (pending as unknown[] | undefined) ?? []) {
      if (!isRecord(item)) continue;
      if (item.includedInRuntime !== false) continue;
      const tableName = item.table;
      const key = item.key;
      if (typeof tableName !== "string" || typeof key !== "string") continue;
      const tableRows = tables[tableName];
      if (!tableRows) continue;
      const keyField = typeof item.keyField === "string" ? item.keyField : "key";
      const expectedKey =
        item.keyField === "key" && !key.startsWith("key=")
          ? key
          : key.includes("=")
            ? key.slice(key.indexOf("=") + 1)
            : key;
      for (const row of tableRows) {
        if (row[keyField] === expectedKey) {
          return fail(
            "invalid_shape",
            `pending value ${tableName}.${key} is marked excluded from runtime but present`,
          );
        }
      }
    }
  }

  // Primary and composite key uniqueness.
  const globalIds = new Set<string>();
  for (const tableName of ["units", "characters", "generals", "formations", "equipment", "techs", "unit_traits"]) {
    for (const row of tables[tableName]) {
      const id = row.id;
      if (typeof id !== "string" || id.length === 0) {
        return fail("invalid_shape", `table ${tableName} row has invalid id`);
      }
      if (globalIds.has(id)) {
        return fail("duplicate_key", `global entity id "${id}" is duplicated`);
      }
      globalIds.add(id);
    }
  }
  const checkUnique = (
    tableName: string,
    keyFields: readonly string[],
  ): ConfigLoadFailure | null => {
    const seen = new Set<string>();
    for (const row of tables[tableName]) {
      const key = keyFields.map((field) => String(row[field])).join("\u0000");
      if (seen.has(key)) {
        return fail("duplicate_key", `duplicate key in ${tableName}: ${keyFields.join(",")}`);
      }
      seen.add(key);
    }
    return null;
  };
  for (const [tableName, keyFields] of [
    ["name_recipes", ["general_id", "char_slot"]],
    ["formation_slots", ["formation_id", "slot_index"]],
    ["drops_unlocks", ["fragment_id"]],
    ["unit_progression", ["star"]],
    ["general_progression", ["star"]],
    ["equipment_effects", ["effect_type"]],
    ["general_skills", ["general_id"]],
    ["general_skill_effects", ["effect_type"]],
    ["battle_modifiers", ["id"]],
    ["acceptance_metrics", ["id"]],
  ] as const) {
    const duplicate = checkUnique(tableName, keyFields);
    if (duplicate) return duplicate;
  }
  const paramKeys = new Set<string>();
  for (const tableName of PARAM_TABLES) {
    for (const row of tables[tableName]) {
      const key = row.key;
      if (typeof key !== "string" || key.length === 0) {
        return fail("invalid_shape", `table ${tableName} row has invalid key`);
      }
      if (paramKeys.has(key)) {
        return fail("duplicate_key", `param key "${key}" is duplicated across param tables`);
      }
      paramKeys.add(key);
    }
  }

  // Reference existence and enabled dependency.
  const entityIndexes = new Map<string, Map<string, Record<string, unknown>>>();
  for (const tableName of ["units", "characters", "generals", "formations", "equipment", "unit_traits"]) {
    entityIndexes.set(
      tableName,
      new Map(tables[tableName].map((row) => [String(row.id), row])),
    );
  }
  const generalSkillsBySkillId = new Map(
    tables.general_skills.map((row) => [String(row.skill_id), row]),
  );
  const dropsIndex = new Map(
    tables.drops_unlocks.map((row) => [String(row.fragment_id), row]),
  );
  const checkRef = (
    sourceTable: string,
    row: Record<string, unknown>,
    field: string,
    index: Map<string, Record<string, unknown>>,
    targetLabel: string,
  ): ConfigLoadFailure | null => {
    const value = row[field];
    if (value === null || value === undefined) return null;
    const key = String(value);
    const target = index.get(key);
    if (!target) {
      return fail(
        "dangling_reference",
        `${sourceTable}.${field}=${key} does not reference ${targetLabel}`,
      );
    }
    if (target.enabled === false && row.enabled !== false) {
      return fail(
        "disabled_reference",
        `${sourceTable}.${field}=${key} references disabled ${targetLabel}`,
      );
    }
    return null;
  };

  const units = entityIndexes.get("units")!;
  const characters = entityIndexes.get("characters")!;
  const generals = entityIndexes.get("generals")!;
  const formations = entityIndexes.get("formations")!;
  const equipment = entityIndexes.get("equipment")!;

  for (const row of tables.characters) {
    let error = checkRef("characters", row, "unit_id", units, "units.id");
    if (error) return error;
    error = checkRef("characters", row, "general_id", generals, "generals.id");
    if (error) return error;
  }
  for (const row of tables.generals) {
    let error = checkRef("generals", row, "formation_id", formations, "formations.id");
    if (error) return error;
    error = checkRef("generals", row, "unlock_fragment_id", dropsIndex, "drops_unlocks.fragment_id");
    if (error) return error;
    error = checkRef("generals", row, "skill_id", generalSkillsBySkillId, "general_skills.skill_id");
    if (error) return error;
  }
  for (const row of tables.units) {
    const error = checkRef("units", row, "trait_id", entityIndexes.get("unit_traits")!, "unit_traits.id");
    if (error) return error;
  }
  for (const row of tables.general_skills) {
    const error = checkRef("general_skills", row, "general_id", generals, "generals.id");
    if (error) return error;
  }
  for (const row of tables.name_recipes) {
    let error = checkRef("name_recipes", row, "general_id", generals, "generals.id");
    if (error) return error;
    error = checkRef("name_recipes", row, "char_id", characters, "characters.id");
    if (error) return error;
  }
  for (const row of tables.formations) {
    const error = checkRef("formations", row, "general_id", generals, "generals.id");
    if (error) return error;
  }
  for (const row of tables.formation_slots) {
    let error = checkRef(
      "formation_slots",
      row,
      "formation_id",
      formations,
      "formations.id",
    );
    if (error) return error;
    if (row.required_unit_id !== null && row.required_unit_id !== undefined && row.required_unit_id !== "@general") {
      error = checkRef(
        "formation_slots",
        row,
        "required_unit_id",
        units,
        "units.id",
      );
      if (error) return error;
    }
  }
  for (const row of tables.equipment) {
    let error = checkRef(
      "equipment",
      row,
      "unlock_fragment_id",
      dropsIndex,
      "drops_unlocks.fragment_id",
    );
    if (error) return error;
    error = checkRef("equipment", row, "allowed_general_id", generals, "generals.id");
    if (error) return error;
  }
  for (const row of tables.techs) {
    const appliesTo = row.applies_to;
    if (appliesTo === null || appliesTo === undefined) continue;
    const text = String(appliesTo);
    if (text.startsWith("tag:")) {
      if (!/^tag:[a-z_]+$/.test(text)) {
        return fail("dangling_reference", `techs.applies_to=${text} is not a valid tag selector`);
      }
      continue;
    }
    const error = checkRef("techs", row, "applies_to", units, "units.id");
    if (error) return error;
  }
  for (const row of tables.drops_unlocks) {
    const targetTable = row.target_type === "general" ? generals : equipment;
    const targetLabel =
      row.target_type === "general" ? "generals.id" : "equipment.id";
    const targetId = String(row.target_id);
    const target = targetTable.get(targetId);
    if (!target) {
      return fail(
        "dangling_reference",
        `drops_unlocks.target_id=${targetId} does not reference ${targetLabel}`,
      );
    }
    if (target.enabled === false && row.enabled !== false) {
      return fail(
        "disabled_reference",
        `drops_unlocks.target_id=${targetId} references disabled ${targetLabel}`,
      );
    }
  }

  return {
    ok: true,
    value: {
      configVersion: runtime.configVersion,
      contentDigest: runtime.contentDigest,
      tables,
      unconfirmed: input.unconfirmed ?? null,
    },
  };
}
