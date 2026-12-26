import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const DESIGN_DIR =
  process.env.ZZDJS_DESIGN_DIR ?? path.resolve(ROOT, "..", "zzdjs_design");

async function readJson(relativePath) {
  return JSON.parse(await readFile(path.join(ROOT, relativePath), "utf8"));
}

async function exists(relativePath) {
  try {
    await access(path.join(ROOT, relativePath));
    return true;
  } catch {
    return false;
  }
}

test("T-00 baseline scripts expose test entry points and reuse existing suites", async () => {
  const pkg = await readJson("package.json");
  assert.equal(typeof pkg.scripts, "object");
  assert.equal(pkg.scripts.test, "node --test tests/*.test.mjs");
  const requiredScripts = [
    "test:unit",
    "test:integration",
    "test:replay",
    "test:map",
    "test:map:build",
  ];
  for (const name of requiredScripts) {
    assert.equal(typeof pkg.scripts[name], "string", name);
    assert.ok(pkg.scripts[name].length > 0, name);
  }
  assert.match(pkg.scripts["test:unit"], /tests\/config-pipeline\.test\.mjs/);
  assert.match(pkg.scripts["test:unit"], /tests\/rng\.test\.mjs/);
  assert.match(pkg.scripts["test:unit"], /tests\/replay\.test\.mjs/);
  assert.match(pkg.scripts["test:unit"], /tests\/save\.test\.mjs/);
  assert.match(
    pkg.scripts["test:integration"],
    /tests\/platform-local-core\.test\.mjs/,
  );
  assert.match(
    pkg.scripts["test:integration"],
    /tests\/platform-douyin\.test\.mjs/,
  );
  assert.match(pkg.scripts["test:integration"], /tests\/test-baseline\.test\.mjs/);
  assert.equal(
    pkg.scripts["test:replay"],
    "node --test tests/replay.test.mjs",
  );
  assert.match(pkg.scripts["test:map"], /build-test-map\.mjs --check/);
  assert.match(pkg.scripts["test:map:build"], /build-test-map\.mjs --write/);

  const testFiles = [
    "tests/config-pipeline.test.mjs",
    "tests/config-runtime.test.mjs",
    "tests/rng.test.mjs",
    "tests/replay.test.mjs",
    "tests/save.test.mjs",
    "tests/platform-boundary.test.mjs",
    "tests/platform-douyin.test.mjs",
    "tests/platform-local-core.test.mjs",
    "tests/test-baseline.test.mjs",
  ];
  for (const file of testFiles) {
    assert.equal(await exists(file), true, `missing suite ${file}`);
  }
});

test("seed registry and fixed fixtures stay bound to current config", async () => {
  const runtime = await readJson("config/runtime.json");
  const registry = await readJson("fixtures/seed-registry.json");
  const vectors = await readJson("fixtures/rng/reference-vectors.json");
  const replay = await readJson("fixtures/replay/golden-replay.json");
  const stress = await readJson("fixtures/stress/load-100-120.json");

  assert.equal(registry.schemaVersion, 1);
  assert.equal(registry.configVersion, runtime.configVersion);
  assert.equal(registry.configDigest, runtime.contentDigest);
  assert.equal(registry.prng.algorithm, "xorshift32");
  assert.equal(registry.prng.version, "xorshift32.v1");
  assert.equal(vectors.algorithm, registry.prng.algorithm);
  assert.equal(vectors.version, registry.prng.version);
  assert.deepEqual(
    registry.prng.referenceVectors.matchSeeds,
    vectors.vectors.map((entry) => entry.matchSeed),
  );
  for (const file of [
    registry.prng.referenceVectors.path,
    registry.replay.goldenReplay,
    registry.replay.goldenTrace,
    registry.stress.fixture,
  ]) {
    assert.equal(await exists(file), true, `missing fixture ${file}`);
  }
  assert.equal(registry.replay.matchSeed, replay.replay.header.matchSeed);
  assert.equal(registry.replay.schemaVersion, replay.schemaVersion);
  assert.equal(
    replay.replay.header.configDigest,
    registry.configDigest,
    "golden replay must bind the frozen config digest",
  );
  assert.equal(stress.configVersion, registry.configVersion);
  assert.equal(stress.configDigest, registry.configDigest);
  assert.equal(stress.matchSeed, registry.stress.matchSeed);
  assert.equal(stress.matchSeed, registry.replay.matchSeed);
});

test("100/120 stress fixture is deterministic, unique and grounded in config/map", async (t) => {
  const stress = await readJson("fixtures/stress/load-100-120.json");
  const units = await readJson("config/generated/tables/units.json");
  const generals = await readJson("config/generated/tables/generals.json");
  const characters = await readJson("config/generated/tables/characters.json");

  assert.equal(stress.schemaVersion, 1);
  assert.equal(stress.fixtureId, "load_100_120_v1");
  assert.equal(stress.matchSeed, 20261218);
  assert.equal(stress.ticks, 130);
  assert.equal(stress.tokens.length, 100);
  assert.equal(stress.simUnits.length, 120);
  assert.equal(stress.lod.defaultPx, 18);
  assert.equal(stress.lod.densePx, 13);
  assert.equal(stress.lod.bloodBarDefaultVisible, false);
  assert.equal(stress.map.cols, 20);
  assert.equal(stress.map.rows, 30);
  assert.equal(stress.map.passableCells, 448);
  assert.equal(stress.map.lanePassableCells, 320);
  assert.equal(stress.map.mountainCells, 120);
  assert.equal(stress.map.wallOrGateCells, 40);

  const unitIds = new Set(units.map((entry) => entry.id));
  const generalIds = new Set(generals.map((entry) => entry.id));
  const hp = new Map(units.map((entry) => [entry.id, entry.hp]));
  for (const entry of generals) hp.set(entry.id, entry.hp);
  const glyph = new Map();
  for (const entry of characters) {
    if (entry.char_type === "unit" && entry.unit_id && !glyph.has(entry.unit_id)) {
      glyph.set(entry.unit_id, entry.glyph);
    }
    if (
      entry.char_type === "name" &&
      entry.general_id &&
      entry.char_slot === 1 &&
      !glyph.has(entry.general_id)
    ) {
      glyph.set(entry.general_id, entry.glyph);
    }
  }

  const ids = new Set();
  const cells = new Set();
  const checkEntity = (entry) => {
    assert.ok(["player", "ai"].includes(entry.side), entry.id);
    assert.ok(["unit", "general"].includes(entry.entityKind), entry.id);
    const pool = entry.entityKind === "unit" ? unitIds : generalIds;
    assert.equal(pool.has(entry.entityId), true, `${entry.id} ${entry.entityId}`);
    assert.ok(Number.isInteger(entry.col) && entry.col >= 0 && entry.col < 20, entry.id);
    assert.ok(Number.isInteger(entry.row) && entry.row >= 0 && entry.row < 30, entry.id);
    const cellKey = `${entry.col},${entry.row}`;
    assert.equal(cells.has(cellKey), false, `duplicate cell ${cellKey}`);
    cells.add(cellKey);
    assert.equal(ids.has(entry.id), false, `duplicate id ${entry.id}`);
    ids.add(entry.id);
  };

  for (const token of stress.tokens) {
    checkEntity(token);
    assert.equal(token.glyph, glyph.get(token.entityId), token.id);
    assert.equal(typeof token.glyph, "string", token.id);
  }
  for (const sim of stress.simUnits) {
    checkEntity(sim);
    assert.equal(sim.maxHp, hp.get(sim.entityId), sim.id);
  }
  assert.equal(ids.size, 220);
  assert.equal(cells.size, 220);

  const scenarioIds = stress.scenarios.map((entry) => entry.id);
  assert.deepEqual(scenarioIds, [
    "render_only_100",
    "sim_only_120",
    "combined_100_120",
    "memory_10_matches",
  ]);
  assert.deepEqual(
    stress.thresholds,
    {
      combinedAvgFpsMin: 50,
      combinedP50FpsMin: 50,
      frameP95MsMax: 33,
      frameP99HardFailMs: 100,
      renderOnlyAvgFpsMin: 30,
      renderOnlyFrameP95MsMax: 33,
      renderOnlyFrameP99MsMax: 50,
      simTickP95MsMax: 5,
      simTickP99MsMax: 16,
      memoryPeakMBMax: 150,
      memoryGrowthPctMax: 10,
      memoryGrowthMBMax: 32,
    },
    "thresholds must follow tech selection report §10.1",
  );

  const mapPath = path.join(DESIGN_DIR, stress.map.sourceFile);
  let mapRaw = null;
  try {
    mapRaw = await readFile(mapPath);
  } catch {
    mapRaw = null;
  }
  if (mapRaw === null) {
    t.diagnostic(
      `设计地图不可用，跳过地形校验: ${mapPath}（夹具字段与坐标结构已校验）`,
    );
    return;
  }
  const mapSha = createHash("sha256").update(mapRaw).digest("hex");
  assert.equal(mapSha, stress.map.sha256);
  const map = JSON.parse(mapRaw.toString("utf8"));
  assert.equal(map.map.cols, 20);
  assert.equal(map.map.rows, 30);
  const blocked = new Set(
    map.cells
      .filter(([, , type]) => ["mountain", "wall", "gate"].includes(type))
      .map(([col, row]) => `${col},${row}`),
  );
  assert.equal(blocked.size, 160);
  for (const entry of [...stress.tokens, ...stress.simUnits]) {
    assert.equal(
      blocked.has(`${entry.col},${entry.row}`),
      false,
      `${entry.id} lies on blocked cell ${entry.col},${entry.row}`,
    );
  }
});

test("evidence templates and directory rules define local and device record shapes", async () => {
  const readme = await readFile(path.join(ROOT, "evidence", "README.md"), "utf8");
  for (const required of [
    "evidence/<task>/verification.md",
    "_template/verification.md",
    "_template/device-run.json",
    "_template/ui-state-record.json",
    "未验证（原因）",
    "未采集",
    "不写入 Token、Cookie、密钥",
  ]) {
    assert.ok(readme.includes(required), `evidence/README.md missing: ${required}`);
  }

  const template = await readFile(
    path.join(ROOT, "evidence", "_template", "verification.md"),
    "utf8",
  );
  for (const heading of [
    "## 结论",
    "## 变更范围",
    "## 命令与结果",
    "## 验收用例映射",
    "## 未验证项与剩余风险",
    "## 下一步负责人",
  ]) {
    assert.ok(template.includes(heading), heading);
  }

  const allowedResults = new Set([
    "通过",
    "失败",
    "未执行",
    "未验证",
    "待确认",
  ]);
  const device = await readJson("evidence/_template/device-run.json");
  for (const key of [
    "schemaVersion",
    "runId",
    "ticket",
    "configVersion",
    "configDigest",
    "buildCommit",
    "buildMode",
    "environment",
    "fixture",
    "samples",
    "cases",
    "artifacts",
    "unverified",
  ]) {
    assert.ok(key in device, `device template missing ${key}`);
  }
  for (const key of [
    "tool",
    "deviceModel",
    "osVersion",
    "douyinVersion",
    "ideVersion",
    "baseLibraryVersion",
    "screen",
    "dpr",
    "safeArea",
  ]) {
    assert.ok(key in device.environment, `environment missing ${key}`);
  }
  assert.ok(Array.isArray(device.samples) && device.samples.length > 0);
  for (const key of [
    "scenario",
    "warmupSeconds",
    "sampleSeconds",
    "repeat",
    "avgFps",
    "p50Fps",
    "frameP95Ms",
    "frameP99Ms",
    "simTickP95Ms",
    "simTickP99Ms",
    "memoryPeakMb",
    "result",
  ]) {
    assert.ok(key in device.samples[0], `sample missing ${key}`);
  }
  assert.ok(allowedResults.has(device.samples[0].result));

  const ui = await readJson("evidence/_template/ui-state-record.json");
  for (const key of [
    "schemaVersion",
    "caseId",
    "screenId",
    "stateId",
    "expected",
    "steps",
    "actual",
    "result",
    "environment",
    "buildCommit",
    "configVersion",
    "screenshot",
  ]) {
    assert.ok(key in ui, `ui template missing ${key}`);
  }
  assert.ok(allowedResults.has(ui.result));
});

test("case map covers every acceptance TC and UI-AC and stays in sync with rules", async () => {
  const result = spawnSync(
    process.execPath,
    [path.join(ROOT, "scripts", "build-test-map.mjs"), "--check"],
    {
      cwd: ROOT,
      encoding: "utf8",
      env: { ...process.env },
    },
  );
  assert.equal(
    result.status,
    0,
    `test-map check failed:\n${result.stdout}\n${result.stderr}`,
  );
  assert.match(
    result.stdout,
    /test-map: (PASS \(\d+ rows: \d+ TC \+ \d+ UI-AC\)|SKIP design coverage)/,
  );

  const csv = await readFile(path.join(ROOT, "tests", "case-map.csv"), "utf8");
  assert.ok(
    csv.startsWith(
      "case_id,source,source_ref,type,summary,owner_ticket,owner_task,related_tasks,automation,test_files,evidence_path,status,notes\n",
    ),
  );
  const rows = csv.trim().split("\n").slice(1);
  assert.ok(rows.length >= 244, `unexpected row count ${rows.length}`);
  assert.ok(rows.some((line) => line.startsWith("TC-SAVE-01,")));
  assert.ok(rows.some((line) => line.startsWith("UI-AC-131,")));
});
