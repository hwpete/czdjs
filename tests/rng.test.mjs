import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  MatchRandomStreams,
  PRNG_ALGORITHM,
  PRNG_VERSION,
  RNG_STREAM_NAMES,
  RngError,
  Xorshift32Stream,
  createMatchRandomStreams,
  deriveStreamSeed,
  isUint32,
  sampleWeighted,
} from "../src/core/rng/index.ts";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

async function loadVectors() {
  return JSON.parse(
    await readFile(
      path.join(ROOT, "fixtures", "rng", "reference-vectors.json"),
      "utf8",
    ),
  );
}

test("xorshift32 reference vectors match the frozen fixture", async () => {
  const fixture = await loadVectors();
  assert.equal(fixture.algorithm, PRNG_ALGORITHM);
  assert.equal(fixture.version, PRNG_VERSION);
  assert.deepEqual(fixture.streamOrder, [...RNG_STREAM_NAMES]);

  for (const vector of fixture.vectors) {
    const streams = new MatchRandomStreams(vector.matchSeed);
    for (const name of RNG_STREAM_NAMES) {
      const expected = vector.streams[name];
      assert.equal(
        deriveStreamSeed(vector.matchSeed, name),
        expected.seed,
        `seed ${vector.matchSeed}/${name}`,
      );
      assert.notEqual(expected.seed, 0, `non-zero seed ${vector.matchSeed}/${name}`);
      const stream = streams.get(name);
      assert.equal(stream.getState(), expected.seed);
      const outputs = [];
      for (let index = 0; index < expected.outputs.length; index += 1) {
        outputs.push(stream.nextUint32());
      }
      assert.deepEqual(outputs, expected.outputs, `outputs ${vector.matchSeed}/${name}`);
      assert.equal(stream.consumption, expected.outputs.length);
      const snapshot = stream.snapshot();
      assert.equal(snapshot.algorithm, PRNG_ALGORITHM);
      assert.equal(snapshot.version, PRNG_VERSION);
      assert.equal(snapshot.state, stream.getState());
      assert.equal(snapshot.draws, expected.outputs.length);
    }
  }
});

test("match streams are isolated, reproducible and cloneable", () => {
  const first = createMatchRandomStreams(12345);
  const second = createMatchRandomStreams(12345);

  for (let index = 0; index < 64; index += 1) {
    first.draw("player").nextUint32();
    second.draw("player").nextUint32();
  }
  const untouched = first.get("player.tech").getState();
  assert.equal(untouched, deriveStreamSeed(12345, "player.tech"));

  assert.equal(
    first.get("player.tech").nextUint32(),
    second.get("player.tech").nextUint32(),
  );
  assert.equal(
    first.tech("ai").nextUint32(),
    second.tech("ai").nextUint32(),
  );
  assert.equal(first.drops().nextUint32(), second.drops().nextUint32());
  assert.equal(
    first.get("player.draw").nextUint32(),
    second.get("player.draw").nextUint32(),
  );

  const clone = first.get("ai.draw").clone();
  const cloneFirst = clone.nextUint32();
  const cloneSecond = clone.nextUint32();
  assert.equal(first.get("ai.draw").nextUint32(), cloneFirst);
  assert.equal(first.get("ai.draw").nextUint32(), cloneSecond);
  const originalState = first.get("ai.draw").getState();
  clone.nextUint32();
  assert.equal(first.get("ai.draw").getState(), originalState);
  assert.notEqual(clone.getState(), originalState);

  const different = createMatchRandomStreams(12346);
  assert.notEqual(
    different.get("player.draw").getState(),
    new MatchRandomStreams(12345).get("player.draw").getState(),
  );

  const snapshot = first.snapshot();
  assert.equal(snapshot.matchSeed, 12345);
  assert.equal(snapshot.version, PRNG_VERSION);
  assert.equal(Object.keys(snapshot.streams).length, RNG_STREAM_NAMES.length);
});

test("xorshift32 rejects invalid initial states and keeps uint32 output", () => {
  for (const bad of [0, -1, 1.5, 0x100000000, Number.NaN]) {
    assert.throws(() => new Xorshift32Stream(bad), RngError);
  }
  assert.equal(isUint32(0), true);
  assert.equal(isUint32(0xffffffff), true);
  assert.equal(isUint32(0x100000000), false);
  assert.equal(isUint32(-0), true);

  for (const bad of [-1, 1.5, 0x100000000, "1"]) {
    assert.throws(() => new MatchRandomStreams(bad), RngError);
  }
  assert.throws(
    () => deriveStreamSeed(1, "unknown.stream"),
    RngError,
  );

  const stream = new Xorshift32Stream(0xffffffff);
  for (let index = 0; index < 1000; index += 1) {
    const value = stream.nextUint32();
    assert.ok(Number.isInteger(value) && value >= 0 && value <= 0xffffffff);
    assert.notEqual(value, 0);
  }
});

test("weighted sampling matches the frozen reference sequence", async () => {
  const fixture = await loadVectors();
  const spec = fixture.weightedSample;
  const pool = spec.pool.map((entry) => ({
    id: entry.id,
    weight: entry.weight,
    value: entry.id,
  }));
  const streams = new MatchRandomStreams(spec.matchSeed);
  const stream = streams.get(spec.stream);
  for (const expected of spec.expected) {
    const before = stream.consumption;
    const pick = sampleWeighted(stream, pool);
    assert.equal(pick.id, expected.id);
    assert.equal(pick.weight, spec.pool.find((e) => e.id === expected.id).weight);
    assert.equal(pick.value, expected.id);
    assert.equal(stream.consumption - before, expected.rawDrawsDelta);
  }

  const reversed = [...pool].reverse();
  const replayStream = new MatchRandomStreams(spec.matchSeed).get(spec.stream);
  const replayIds = spec.expected.map(
    () => sampleWeighted(replayStream, reversed).id,
  );
  assert.deepEqual(
    replayIds,
    spec.expected.map((entry) => entry.id),
    "stable ID ordering makes pool input order irrelevant",
  );
});

test("weighted sampling rejects invalid pools before consuming random values", () => {
  const stream = new Xorshift32Stream(12345);
  const before = stream.consumption;
  assert.throws(() => sampleWeighted(stream, []), RngError);
  assert.throws(
    () =>
      sampleWeighted(stream, [
        { id: "a", weight: 0, value: 1 },
        { id: "b", weight: 0, value: 2 },
      ]),
    RngError,
  );
  assert.throws(
    () => sampleWeighted(stream, [{ id: "", weight: 1, value: 1 }]),
    RngError,
  );
  assert.throws(
    () =>
      sampleWeighted(stream, [
        { id: "a", weight: 1, value: 1 },
        { id: "a", weight: 2, value: 2 },
      ]),
    RngError,
  );
  assert.throws(
    () => sampleWeighted(stream, [{ id: "a", weight: 1.5, value: 1 }]),
    RngError,
  );
  assert.throws(
    () =>
      sampleWeighted(stream, [
        { id: "a", weight: 0xffffffff, value: 1 },
        { id: "b", weight: 1, value: 2 },
      ]),
    RngError,
  );
  assert.equal(stream.consumption, before);
});

test("weighted sampling skips zero and out-of-range raw outputs with rejection", () => {
  const raw = [
    0, // discarded zero output
    0xffffffff, // mapped 0xfffffffe >= limit 4294967292, rejected
    1, // mapped 0, accepted -> first weight unit (id "a")
    1840700269, // mapped 1840700268, accepted -> weight unit 3 (id "b")
  ];
  let calls = 0;
  const fakeStream = {
    nextUint32() {
      const value = raw[calls];
      calls += 1;
      return value;
    },
  };
  const pool = [
    { id: "b", weight: 4, value: "B" },
    { id: "a", weight: 3, value: "A" },
  ];
  assert.equal(sampleWeighted(fakeStream, pool).value, "A");
  assert.equal(calls, 3);
  assert.equal(sampleWeighted(fakeStream, pool).value, "B");
  assert.equal(calls, 4);
});

test("rng core stays platform-free and deterministic", async () => {
  const source = await readFile(
    path.join(ROOT, "src", "core", "rng", "index.ts"),
    "utf8",
  );
  assert.doesNotMatch(source, /platform\//);
  assert.doesNotMatch(source, /node:/);
  assert.doesNotMatch(source, /Math\.random/);
  assert.doesNotMatch(source, /Date\./);
  assert.doesNotMatch(source, /localeCompare/);
});
