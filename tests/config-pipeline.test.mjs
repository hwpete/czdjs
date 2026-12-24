import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildConfig,
  checkConfig,
  formatViolation,
  runPipeline,
  sha256,
} from "../scripts/lib/config-pipeline.mjs";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const FIXTURE_DIR = path.join(ROOT, "fixtures", "bad-config");

async function createFixtureRoot(fixtureName) {
  const tempRoot = await mkdtemp(path.join(os.tmpdir(), "czdjs-config-"));
  await mkdir(path.join(tempRoot, "sys_design"), { recursive: true });
  await mkdir(path.join(tempRoot, "config"), { recursive: true });
  const fixturePath = path.join(FIXTURE_DIR, fixtureName);
  const fixtureBytes = await readFile(fixturePath);
  const targetSource = path.join(tempRoot, "sys_design", "fixture.xlsx");
  await writeFile(targetSource, fixtureBytes);
  const schema = JSON.parse(
    await readFile(path.join(ROOT, "config", "schema.json"), "utf8"),
  );
  schema.source.path = "sys_design/fixture.xlsx";
  schema.source.sha256 = sha256(fixtureBytes);
  await writeFile(
    path.join(tempRoot, "config", "schema.json"),
    `${JSON.stringify(schema, null, 2)}\n`,
    "utf8",
  );
  return { tempRoot, fixtureBytes };
}

function findViolation(result, predicate) {
  return result.violations.find(predicate);
}

test("real v2.0 baseline converts deterministically and separates pending values", async () => {
  const first = await runPipeline({ root: ROOT });
  const second = await runPipeline({ root: ROOT });
  assert.equal(first.ok, true, first.violations?.map(formatViolation).join("\n"));
  assert.equal(second.ok, true);

  assert.equal(first.schema.configVersion, "2.0.2");
  assert.equal(first.sourceSha, first.schema.source.sha256);
  assert.equal(first.contentDigest, second.contentDigest);
  assert.equal(first.runtime.manifestSha256, second.runtime.manifestSha256);
  assert.equal(first.outputFiles.size, 35);
  for (const [relPath, bytes] of first.outputFiles.entries()) {
    assert.ok(
      second.outputFiles.get(relPath).equals(bytes),
      `${relPath} must be byte-identical across runs`,
    );
  }

  assert.equal(Object.keys(first.runtimeTables).length, 16);
  assert.equal(first.manifest.tables.units.runtimeRows, 4);
  assert.equal(first.manifest.tables.units.provenance.provisional, 4);
  assert.equal(first.manifest.tables.mode_params.runtimeRows, 59);
  assert.equal(first.manifest.tables.economy_params.runtimeRows, 12);
  assert.equal(first.manifest.tables.barracks.runtimeRows, 16);
  assert.equal(first.manifest.tables.hex_grid.runtimeRows, 16);
  assert.equal(first.manifest.deduplicatedKeys.length, 16);

  const unit = first.runtimeTables.units[0];
  assert.equal(unit.id, "unit_daodun");
  assert.equal(unit.attack_interval, 1000);
  assert.equal("source" in unit, false);
  assert.deepEqual(unit.tags, ["front", "melee"]);

  const tech = first.runtimeTables.techs[0];
  assert.equal(tech.effect_value, 80);
  assert.equal(tech.tier, 1);

  const modeKeys = first.runtimeTables.mode_params.map((row) => row.key);
  assert.equal(modeKeys.includes("hex_orientation"), false);
  assert.equal(modeKeys.includes("map_id"), false);
  assert.equal(modeKeys.includes("lateral_allow_non_reducing"), false);
  assert.equal(
    first.runtimeTables.mode_params.some(
      (row) => row.key === "tick_seconds" && row.value === 100,
    ),
    true,
  );

  const economyKeys = first.runtimeTables.economy_params.map((row) => row.key);
  assert.equal(economyKeys.includes("farm_yield_per_tick"), false);
  assert.equal(economyKeys.includes("farmer_cap"), false);
  assert.equal(economyKeys.includes("barracks_slots"), false);
  const economyValue = (key) =>
    first.runtimeTables.economy_params.find((row) => row.key === key)?.value;
  assert.equal(economyValue("gold_start"), 8);
  assert.equal(economyValue("gold_per_round"), 16);
  assert.equal(economyValue("gold_first_round"), 24);
  assert.equal(economyValue("gold_10_round_total"), 168);
  const hexKeys = first.runtimeTables.hex_grid.map((row) => row.key);
  assert.equal(hexKeys.includes("hex_origin_x"), false);
  assert.equal(hexKeys.includes("hex_origin_y"), false);

  const pendingKeys = first.unconfirmed.pending.map(
    (entry) => `${entry.table}.${entry.key}`,
  );
  assert.deepEqual(
    pendingKeys.sort(),
    [
      "economy_params.key=farm_yield_per_tick",
      "economy_params.key=farmer_cap",
      "equipment.id=eq_xuantiejia",
      "hex_grid.key=hex_origin_x",
      "hex_grid.key=hex_origin_y",
    ].sort(),
  );
  const pendingEconomy = first.unconfirmed.pending.find(
    (entry) => entry.key === "key=farm_yield_per_tick",
  );
  assert.equal(pendingEconomy.includedInRuntime, false);
  assert.equal(pendingEconomy.value, 8);
  const pendingEquipment = first.unconfirmed.pending.find(
    (entry) => entry.key === "id=eq_xuantiejia",
  );
  assert.equal(pendingEquipment.includedInRuntime, true);
  assert.ok(first.unconfirmed.provisional.length > 0);

  const allParamKeys = [];
  for (const tableName of [
    "economy_params",
    "mode_params",
    "hex_grid",
    "occupancy",
    "pathfinding",
    "barracks",
    "map",
  ]) {
    allParamKeys.push(...first.runtimeTables[tableName].map((row) => row.key));
  }
  assert.equal(new Set(allParamKeys).size, allParamKeys.length);

  const csvText = first.outputFiles.get("config/csv/units.csv").toString("utf8");
  assert.match(csvText, /^id,name,role,/);
  assert.match(csvText, /unit_daodun,刀盾兵,melee/);
  const mapCsv = first.outputFiles.get("config/csv/map.csv").toString("utf8");
  assert.match(mapCsv, /^key,value,unit,note,source\n/);
  assert.match(mapCsv, /farm_zone_coord_space,battle_viewport_720x960,enum,/);

  const checked = await checkConfig({ root: ROOT });
  assert.equal(checked.ok, true, checked.violations?.map(formatViolation).join("\n"));
});

const BAD_FIXTURES = [
  {
    fixture: "bad-precision.xlsx",
    rule: "PRECISION_EXCEEDED",
    table: "techs",
    row: 2,
    column: "effect_value",
    key: "id=tech_m1_t1",
  },
  {
    fixture: "bad-dangling-ref.xlsx",
    rule: "REF_NOT_FOUND",
    table: "characters",
    row: 2,
    column: "unit_id",
    key: "id=char_daodun",
  },
  {
    fixture: "bad-disabled-ref.xlsx",
    rule: "REF_DISABLED",
    table: "characters",
    row: 5,
    column: "unit_id",
    key: "id=char_qibing",
  },
  {
    fixture: "bad-composite-key.xlsx",
    rule: "DUPLICATE_COMPOSITE_KEY",
    table: "formation_slots",
    row: 3,
    column: "formation_id,slot_index",
    key: "formation_id=form_qinglong,slot_index=1",
  },
  {
    fixture: "bad-duplicate-id.xlsx",
    rule: "DUPLICATE_PRIMARY_KEY",
    table: "techs",
    row: 3,
    column: "id",
    key: "id=tech_m1_t1",
  },
  {
    fixture: "bad-tech-tier.xlsx",
    rule: "TECH_FAMILY_TIER_COMPLETENESS",
    table: "techs",
    row: null,
    column: "tier",
    key: "family=tech_m1",
  },
  {
    fixture: "bad-name-recipe.xlsx",
    rule: "NAME_RECIPE_CONSISTENCY",
    table: "name_recipes",
    row: 3,
    column: "char_id",
    key: "general_id=gen_guanyu,char_slot=2",
  },
  {
    fixture: "bad-header-order.xlsx",
    rule: "HEADER_MISMATCH",
    table: "techs",
    row: 1,
    column: null,
    key: "header",
  },
  {
    fixture: "bad-row-count.xlsx",
    rule: "ROW_COUNT_MISMATCH",
    table: "units",
    row: null,
    column: null,
    key: "rows=3",
  },
  {
    fixture: "bad-row-width.xlsx",
    rule: "ROW_WIDTH_MISMATCH",
    table: "units",
    row: 2,
    column: null,
    key: "id=unit_daodun",
  },
  {
    fixture: "bad-enum.xlsx",
    rule: "ENUM_INVALID",
    table: "units",
    row: 2,
    column: "role",
    key: "id=unit_daodun",
  },
  {
    fixture: "bad-required.xlsx",
    rule: "REQUIRED_MISSING",
    table: "characters",
    row: 2,
    column: "glyph",
    key: "id=char_daodun",
  },
  {
    fixture: "bad-status.xlsx",
    rule: "STATUS_CATEGORY_VALID",
    table: "economy_params",
    row: 2,
    column: "status",
    key: "key=gold_start",
  },
  {
    fixture: "bad-param-duplicate.xlsx",
    rule: "PARAM_DUPLICATE_MISMATCH",
    table: "mode_params",
    row: 49,
    column: "value",
    key: "key=lateral_allow_non_reducing",
  },
];

test("bad table fixtures fail with file,row,column,key and rule without writing artifacts", async () => {
  for (const expected of BAD_FIXTURES) {
    const { tempRoot } = await createFixtureRoot(expected.fixture);
    try {
      const result = await buildConfig({ root: tempRoot });
      assert.equal(result.ok, false, `${expected.fixture} should fail`);
      const found = findViolation(
        result,
        (item) =>
          item.rule === expected.rule &&
          item.table === expected.table &&
          item.column === expected.column &&
          item.key === expected.key &&
          (expected.row === null ? item.row === null : item.row === expected.row),
      );
      assert.ok(
        found,
        `${expected.fixture}: expected ${expected.rule} ${expected.table} ${expected.column} ${expected.key}; got:\n${result.violations
          .map(formatViolation)
          .join("\n")}`,
      );
      assert.match(found.file, new RegExp(`#${expected.table}$`));
      assert.equal(typeof found.row, expected.row === null ? "object" : "number");
      assert.equal(typeof found.column, expected.column === null ? "object" : "string");
      assert.equal(typeof found.key, "string");
      assert.match(formatViolation(found), /row=/);
      assert.match(formatViolation(found), /column=/);
      assert.match(formatViolation(found), /key=/);
      await assert.rejects(
        readFile(path.join(tempRoot, "config", "runtime.json")),
        /ENOENT/,
      );
      await assert.rejects(
        readFile(path.join(tempRoot, "config", "generated", "manifest.json")),
        /ENOENT/,
      );
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  }
});

test("source digest mismatch is rejected", async () => {
  const { tempRoot } = await createFixtureRoot("valid-changed.xlsx");
  try {
    const schemaPath = path.join(tempRoot, "config", "schema.json");
    const schema = JSON.parse(await readFile(schemaPath, "utf8"));
    schema.source.sha256 = "0".repeat(64);
    await writeFile(schemaPath, `${JSON.stringify(schema, null, 2)}\n`, "utf8");
    const result = await buildConfig({ root: tempRoot });
    assert.equal(result.ok, false);
    const violation = result.violations.find(
      (item) => item.rule === "SOURCE_SHA_MISMATCH",
    );
    assert.ok(violation);
    assert.equal(violation.file, "sys_design/fixture.xlsx");
    assert.equal(violation.key, "source.sha256");
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }
});

test("failed rebuild preserves the previous valid artifacts and version binding rejects content reuse", async () => {
  const { tempRoot } = await createFixtureRoot("valid-changed.xlsx");
  try {
    const built = await buildConfig({ root: tempRoot });
    assert.equal(built.ok, true, built.violations?.map(formatViolation).join("\n"));
    const beforeManifest = await readFile(
      path.join(tempRoot, "config", "generated", "manifest.json"),
    );
    const beforeRuntime = await readFile(
      path.join(tempRoot, "config", "runtime.json"),
    );
    const beforeUnits = await readFile(
      path.join(tempRoot, "config", "generated", "tables", "units.json"),
    );

    // Same config_version (2.0.1) but different valid content must be rejected.
    const schemaPath = path.join(tempRoot, "config", "schema.json");
    const badSource = await readFile(
      path.join(FIXTURE_DIR, "bad-precision.xlsx"),
    );
    await writeFile(path.join(tempRoot, "sys_design", "fixture.xlsx"), badSource);
    const schema = JSON.parse(await readFile(schemaPath, "utf8"));
    schema.source.sha256 = sha256(badSource);
    await writeFile(schemaPath, `${JSON.stringify(schema, null, 2)}\n`, "utf8");

    const failed = await buildConfig({ root: tempRoot });
    assert.equal(failed.ok, false);
    assert.ok(
      failed.violations.some((item) => item.rule === "PRECISION_EXCEEDED"),
    );
    assert.ok(
      (
        await readFile(path.join(tempRoot, "config", "generated", "manifest.json"))
      ).equals(beforeManifest),
    );
    assert.ok(
      (await readFile(path.join(tempRoot, "config", "runtime.json"))).equals(
        beforeRuntime,
      ),
    );
    assert.ok(
      (
        await readFile(
          path.join(tempRoot, "config", "generated", "tables", "units.json"),
        )
      ).equals(beforeUnits),
    );

    // A valid content change under the same config_version must also fail version binding.
    const validChanged = await readFile(
      path.join(FIXTURE_DIR, "valid-changed.xlsx"),
    );
    await writeFile(path.join(tempRoot, "sys_design", "fixture.xlsx"), validChanged);
    schema.source.sha256 = sha256(validChanged);
    schema.tables.units.expectedSourceRows = 4;
    await writeFile(schemaPath, `${JSON.stringify(schema, null, 2)}\n`, "utf8");
    const versionsPath = path.join(tempRoot, "config", "versions.json");
    const versions = JSON.parse(await readFile(versionsPath, "utf8"));
    versions.versions["2.0.2"] = "f".repeat(64);
    await writeFile(versionsPath, `${JSON.stringify(versions, null, 2)}\n`, "utf8");
    const reuse = await buildConfig({ root: tempRoot });
    assert.equal(reuse.ok, false);
    assert.ok(
      reuse.violations.some((item) => item.rule === "VERSION_CONTENT_MISMATCH"),
    );
    assert.ok(
      (
        await readFile(path.join(tempRoot, "config", "generated", "manifest.json"))
      ).equals(beforeManifest),
    );
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }
});

test("check detects artifact drift and unbound config version", async () => {
  const { tempRoot } = await createFixtureRoot("valid-changed.xlsx");
  try {
    const built = await buildConfig({ root: tempRoot });
    assert.equal(built.ok, true);

    const unitsPath = path.join(
      tempRoot,
      "config",
      "generated",
      "tables",
      "units.json",
    );
    const unitsText = await readFile(unitsPath, "utf8");
    await writeFile(unitsPath, unitsText.replace("盾刀兵", "刀盾兵"), "utf8");
    const drift = await checkConfig({ root: tempRoot });
    assert.equal(drift.ok, false);
    assert.ok(drift.violations.some((item) => item.rule === "ARTIFACT_DRIFT"));
    assert.equal(
      drift.violations.find((item) => item.rule === "ARTIFACT_DRIFT").file,
      "config/generated/tables/units.json",
    );

    const versionsPath = path.join(tempRoot, "config", "versions.json");
    const versions = JSON.parse(await readFile(versionsPath, "utf8"));
    delete versions.versions["2.0.2"];
    await writeFile(versionsPath, `${JSON.stringify(versions, null, 2)}\n`, "utf8");
    await writeFile(unitsPath, unitsText, "utf8");
    const unbound = await checkConfig({ root: tempRoot });
    assert.equal(unbound.ok, false);
    assert.ok(unbound.violations.some((item) => item.rule === "VERSION_UNBOUND"));
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }
});
