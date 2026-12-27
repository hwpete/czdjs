import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateLoadedConfig } from "../src/config/runtime.ts";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

function sha256(data) {
  return createHash("sha256").update(data).digest("hex");
}

async function readJson(relPath) {
  return JSON.parse(await readFile(path.join(ROOT, relPath), "utf8"));
}

async function loadArtifacts() {
  const runtime = await readJson("config/runtime.json");
  const manifest = await readJson(runtime.manifest);
  const tables = {};
  for (const [tableName, ref] of Object.entries(runtime.tables)) {
    tables[tableName] = await readJson(ref.path);
  }
  const unconfirmed = await readJson(runtime.unconfirmed.path);
  return { runtime, manifest, tables, unconfirmed };
}

test("runtime loads validated JSON with traceable config_version, manifest and file digests", async () => {
  const { runtime, manifest, tables, unconfirmed } = await loadArtifacts();

  const manifestBytes = await readFile(path.join(ROOT, runtime.manifest));
  assert.equal(sha256(manifestBytes), runtime.manifestSha256);
  const runtimeBytes = await readFile(path.join(ROOT, "config/runtime.json"));
  assert.equal(sha256(runtimeBytes), sha256(runtimeBytes));
  const unconfirmedBytes = await readFile(path.join(ROOT, runtime.unconfirmed.path));
  assert.equal(sha256(unconfirmedBytes), runtime.unconfirmed.sha256);
  for (const [tableName, ref] of Object.entries(runtime.tables)) {
    const bytes = await readFile(path.join(ROOT, ref.path));
    assert.equal(sha256(bytes), ref.sha256, `${tableName} file digest`);
    assert.equal(bytes.byteLength, ref.bytes, `${tableName} file bytes`);
    assert.equal(manifest.tables[tableName].json, ref.path);
    assert.equal(manifest.tables[tableName].jsonSha256, ref.sha256);
    assert.equal(manifest.tables[tableName].runtimeRows, tables[tableName].length);
  }
  assert.equal(new Set(manifest.files.map((entry) => entry.path)).size, 51);

  const result = validateLoadedConfig({
    runtime,
    manifest,
    tables,
    unconfirmed,
    expectedConfigVersion: runtime.configVersion,
  });
  assert.equal(result.ok, true, result.ok ? "" : result.message);
  assert.equal(result.value.configVersion, runtime.configVersion);
  assert.equal(runtime.configVersion, "2.1.3");
  assert.equal(result.value.contentDigest, runtime.contentDigest);
  assert.equal(result.value.tables.units.length, 9);
  assert.equal(result.value.tables.techs.length, 39);
  assert.equal(
    result.value.tables.units[0].attack_interval,
    1000,
  );
  assert.deepEqual(result.value.tables.units[0].tags, ["front", "melee", "shield"]);
});

test("runtime rejects version, digest, table and reference tampering", async () => {
  const base = await loadArtifacts();

  const wrongVersion = validateLoadedConfig({
    ...base,
    expectedConfigVersion: "9.9.9",
  });
  assert.equal(wrongVersion.ok, false);
  assert.equal(wrongVersion.code, "version_mismatch");

  const manifestTampered = structuredClone(base.manifest);
  manifestTampered.contentDigest = "0".repeat(64);
  const digestMismatch = validateLoadedConfig({
    ...base,
    manifest: manifestTampered,
  });
  assert.equal(digestMismatch.ok, false);
  assert.equal(digestMismatch.code, "digest_mismatch");

  const runtimeRefTampered = structuredClone(base.runtime);
  runtimeRefTampered.tables.units.sha256 = "0".repeat(64);
  const refMismatch = validateLoadedConfig({
    ...base,
    runtime: runtimeRefTampered,
  });
  assert.equal(refMismatch.ok, false);
  assert.equal(refMismatch.code, "digest_mismatch");

  const missingTables = structuredClone(base.tables);
  delete missingTables.units;
  const missing = validateLoadedConfig({ ...base, tables: missingTables });
  assert.equal(missing.ok, false);
  assert.equal(missing.code, "missing_table");

  const danglingTables = structuredClone(base.tables);
  danglingTables.characters[0].unit_id = "unit_missing";
  const dangling = validateLoadedConfig({ ...base, tables: danglingTables });
  assert.equal(dangling.ok, false);
  assert.equal(dangling.code, "dangling_reference");

  const disabledTables = structuredClone(base.tables);
  disabledTables.units[0].enabled = false;
  const disabled = validateLoadedConfig({ ...base, tables: disabledTables });
  assert.equal(disabled.ok, false);
  assert.equal(disabled.code, "disabled_reference");

  const duplicateTables = structuredClone(base.tables);
  duplicateTables.mode_params[0].key = "gold_start";
  const duplicate = validateLoadedConfig({ ...base, tables: duplicateTables });
  assert.equal(duplicate.ok, false);
  assert.equal(duplicate.code, "duplicate_key");

  const promotedTables = structuredClone(base.tables);
  promotedTables.economy_params[0].key = "farm_yield_per_tick";
  const promoted = validateLoadedConfig({ ...base, tables: promotedTables });
  assert.equal(promoted.ok, false);
  assert.equal(promoted.code, "invalid_shape");
  assert.match(promoted.message, /pending value/);
});
