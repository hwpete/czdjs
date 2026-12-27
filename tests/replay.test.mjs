import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  ReplayDigestRecorder,
  ReplayError,
  buildReplaySummary,
  canonicalDigest,
  canonicalSerialize,
  checkReplayCompatibility,
  compareDigestSequences,
  digestFinal,
  digestReplay,
  digestTick,
  parseReplayJson,
  serializeReplay,
  sha256Hex,
  validateReplay,
} from "../src/core/replay/index.ts";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

async function readJson(relPath) {
  return JSON.parse(await readFile(path.join(ROOT, relPath), "utf8"));
}

test("pure TypeScript sha256 matches node:crypto on UTF-8 inputs", () => {
  const samples = [
    "",
    "abc",
    "中文测试",
    "emoji \u{1f600} text",
    "a".repeat(55),
    "a".repeat(56),
    "a".repeat(64),
    "a".repeat(1000),
    "{\"b\":1,\"a\":[2,3]}",
  ];
  for (const sample of samples) {
    const expected = createHash("sha256").update(sample, "utf8").digest("hex");
    assert.equal(sha256Hex(sample), expected, `length ${sample.length}`);
  }
});

test("canonical serialization sorts keys, preserves array order and rejects non-canonical values", () => {
  assert.equal(
    canonicalSerialize({ b: 1, a: { d: [3, 2, 1], c: "x" } }),
    '{"a":{"c":"x","d":[3,2,1]},"b":1}',
  );
  assert.equal(canonicalSerialize({ a: -0, b: 0 }), '{"a":0,"b":0}');
  assert.equal(
    canonicalSerialize({ z: "\u4e2d\u6587", a: null }),
    '{"a":null,"z":"中文"}',
  );
  assert.equal(
    canonicalDigest({ b: [1, 2], a: "x" }),
    canonicalDigest({ a: "x", b: [1, 2] }),
  );
  assert.notEqual(
    canonicalDigest({ a: [1, 2] }),
    canonicalDigest({ a: [2, 1] }),
  );

  const badValues = [
    1.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.MAX_SAFE_INTEGER + 1,
    undefined,
    () => 1,
    1n,
    new Date(0),
    new Map(),
  ];
  for (const bad of badValues) {
    assert.throws(() => canonicalSerialize({ value: bad }), /at \$\.value|unsupported/);
  }
  const cycle = {};
  cycle.self = cycle;
  assert.throws(() => canonicalSerialize(cycle), /cyclic reference/);
});

test("golden replay fixture validates, serializes and digests reproducibly", async () => {
  const fixture = await readJson("fixtures/replay/golden-replay.json");
  const validated = validateReplay(fixture.replay);
  assert.equal(validated.ok, true, validated.ok ? "" : validated.message);

  const replay = validated.value;
  assert.equal(digestReplay(replay), fixture.expected.inputDigest);
  assert.deepEqual(buildReplaySummary(replay), fixture.expected.summary);

  const serialized = serializeReplay(replay);
  const reparsed = parseReplayJson(serialized);
  assert.equal(reparsed.ok, true, reparsed.ok ? "" : reparsed.message);
  assert.equal(serializeReplay(reparsed.value), serialized);
  assert.equal(digestReplay(reparsed.value), fixture.expected.inputDigest);

  const reordered = {
    orders: replay.orders,
    openingSnapshot: replay.openingSnapshot,
    header: replay.header,
    schemaVersion: 1,
  };
  const reorderedResult = validateReplay(reordered);
  assert.equal(reorderedResult.ok, true);
  assert.equal(digestReplay(reorderedResult.value), fixture.expected.inputDigest);
});

test("replay compatibility reports config, digest and algorithm version mismatches", async () => {
  const fixture = await readJson("fixtures/replay/golden-replay.json");
  const validated = validateReplay(fixture.replay);
  assert.equal(validated.ok, true);
  const replay = validated.value;
  const environment = {
    configVersion: replay.header.configVersion,
    configDigest: replay.header.configDigest,
    simVersion: replay.header.simVersion,
    prngVersion: replay.header.prngVersion,
  };

  assert.deepEqual(checkReplayCompatibility(replay, environment), { ok: true });

  const cases = [
    ["configVersion", "9.9.9", "config_version_mismatch"],
    ["configDigest", "0".repeat(64), "config_digest_mismatch"],
    ["simVersion", "sim.v2", "sim_version_mismatch"],
    ["prngVersion", "xorshift32.v0", "prng_version_mismatch"],
  ];
  for (const [field, value, code] of cases) {
    const result = checkReplayCompatibility(replay, {
      ...environment,
      [field]: value,
    });
    assert.equal(result.ok, false);
    assert.equal(result.code, code, field);
  }
});

test("replay validation rejects shape, ordering and float violations", async () => {
  const fixture = await readJson("fixtures/replay/golden-replay.json");
  const base = fixture.replay;
  const clone = () => JSON.parse(JSON.stringify(base));

  const invalidCases = [
    ["unsupported schema", (r) => { r.schemaVersion = 2; }, "unsupported_schema"],
    ["unknown top-level key", (r) => { r.extra = 1; }, "invalid_shape"],
    ["unknown order key", (r) => { r.orders[0].extra = 1; }, "invalid_shape"],
    ["float gold", (r) => { r.openingSnapshot.player.initialGold = 30.5; }, "invalid_shape"],
    ["negative food", (r) => { r.openingSnapshot.ai.initialFood = -1; }, "invalid_shape"],
    ["barracks length", (r) => { r.openingSnapshot.player.barracks.pop(); }, "invalid_shape"],
    ["barracks entry", (r) => { r.openingSnapshot.player.barracks[0] = ""; }, "invalid_shape"],
    ["unit_pool not array", (r) => { r.openingSnapshot.player.unit_pool = { unitId: "unit_daodun" }; }, "invalid_shape"],
    ["unit_pool duplicate", (r) => { r.openingSnapshot.player.unit_pool = ["unit_daodun", "unit_daodun"]; }, "invalid_shape"],
    ["unit_pool empty id", (r) => { r.openingSnapshot.player.unit_pool = ["", "unit_daodun"]; }, "invalid_shape"],
    ["bad side", (r) => { r.orders[0].side = "enemy"; }, "invalid_shape"],
    ["non-increasing seq", (r) => { r.orders[1].seq = 0; }, "invalid_shape"],
    ["decreasing round", (r) => { r.orders[0].round = 2; }, "invalid_shape"],
    ["non-increasing confirmSeq", (r) => { r.orders[2].confirmSeq = 0; }, "invalid_shape"],
    ["missing timeoutLock", (r) => { delete r.orders[0].timeoutLock; }, "invalid_shape"],
    ["float payload", (r) => { r.orders[0].payload = { x: 0.1 }; }, "invalid_value"],
    ["bad config digest", (r) => { r.header.configDigest = "ABC"; }, "invalid_shape"],
    ["bad match seed", (r) => { r.header.matchSeed = 0x100000000; }, "invalid_shape"],
  ];

  for (const [label, mutate, expectedCode] of invalidCases) {
    const candidate = clone();
    mutate(candidate);
    const result = validateReplay(candidate);
    assert.equal(result.ok, false, label);
    assert.equal(result.code, expectedCode, label);
  }

  assert.equal(parseReplayJson("{not json").ok, false);
});

test("golden trace digests match tick, final and recorder outputs", async () => {
  const fixture = await readJson("fixtures/replay/golden-trace.json");
  const recorder = new ReplayDigestRecorder();
  const tickDigests = fixture.frames.map((frame) => ({
    tick: frame.tick,
    digest: recorder.recordTick({
      tick: frame.tick,
      state: frame.state,
      events: frame.events,
      rng: frame.rng,
    }),
  }));
  assert.deepEqual(tickDigests, fixture.expectedTickDigests);
  for (const frame of fixture.frames) {
    assert.equal(
      digestTick({
        tick: frame.tick,
        state: frame.state,
        events: frame.events,
        rng: frame.rng,
      }),
      fixture.expectedTickDigests.find((entry) => entry.tick === frame.tick)
        .digest,
    );
  }

  const finalDigest = recorder.recordFinal(
    fixture.finalState,
    fixture.finalEvents,
  );
  assert.equal(finalDigest, fixture.expectedFinalDigest);
  assert.equal(
    digestFinal(fixture.finalState, fixture.finalEvents),
    fixture.expectedFinalDigest,
  );
  assert.equal(recorder.finalDigest, fixture.expectedFinalDigest);
  assert.deepEqual(recorder.toTrace(), {
    schemaVersion: 1,
    tickDigests: fixture.expectedTickDigests,
    finalDigest: fixture.expectedFinalDigest,
  });

  assert.throws(() => recorder.recordTick({ tick: 1, state: {} }), ReplayError);
  assert.throws(() => recorder.recordFinal({}), ReplayError);
  assert.throws(() => digestTick({ tick: 1.5, state: {} }), ReplayError);
  assert.throws(() => digestTick({ tick: 0, state: undefined }), ReplayError);
});

test("digest sequence comparison reports the first differing tick or length", async () => {
  const fixture = await readJson("fixtures/replay/golden-trace.json");
  const expected = fixture.expectedTickDigests;
  const same = compareDigestSequences(expected, expected.map((e) => ({ ...e })));
  assert.equal(same.equal, true);
  assert.equal(same.firstMismatchIndex, null);

  const digestMismatch = compareDigestSequences(expected, [
    expected[0],
    { tick: expected[1].tick, digest: "f".repeat(64) },
  ]);
  assert.equal(digestMismatch.equal, false);
  assert.equal(digestMismatch.reason, "digest");
  assert.equal(digestMismatch.firstMismatchIndex, 1);
  assert.equal(digestMismatch.expected.tick, 1);

  const tickMismatch = compareDigestSequences(expected, [
    expected[0],
    { tick: 2, digest: expected[1].digest },
  ]);
  assert.equal(tickMismatch.reason, "tick");
  assert.equal(tickMismatch.firstMismatchIndex, 1);

  const shorter = compareDigestSequences(expected, [expected[0]]);
  assert.equal(shorter.equal, false);
  assert.equal(shorter.reason, "length");
  assert.equal(shorter.firstMismatchIndex, 1);
  assert.equal(shorter.expected.tick, 1);
  assert.equal(shorter.actual, null);
});

test("replay core stays platform-free and excludes non-deterministic sources", async () => {
  const files = ["index.ts", "canonical.ts", "sha256.ts"];
  for (const file of files) {
    const source = await readFile(
      path.join(ROOT, "src", "core", "replay", file),
      "utf8",
    );
    assert.doesNotMatch(source, /platform\//, file);
    assert.doesNotMatch(source, /node:/, file);
    assert.doesNotMatch(source, /Math\.random/, file);
    assert.doesNotMatch(source, /Date\./, file);
    assert.doesNotMatch(source, /localeCompare/, file);
  }
});
