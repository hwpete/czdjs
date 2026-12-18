export const PRNG_ALGORITHM = "xorshift32" as const;
export const PRNG_VERSION = "xorshift32.v1" as const;
export const UINT32_MAX = 0xffffffff;
export const WEIGHTED_SAMPLE_RANGE = 0xffffffff;

export type RngSide = "player" | "ai";
export type RngPurpose = "draw" | "tech";
export type RngStreamName =
  | "player.draw"
  | "player.tech"
  | "ai.draw"
  | "ai.tech"
  | "drops";

export const RNG_STREAM_NAMES = [
  "player.draw",
  "player.tech",
  "ai.draw",
  "ai.tech",
  "drops",
] as const satisfies readonly RngStreamName[];

export class RngError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RngError";
  }
}

export function isUint32(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= UINT32_MAX
  );
}

function assertUint32(value: unknown, label: string): number {
  if (!isUint32(value)) {
    throw new RngError(`${label} must be an unsigned 32-bit integer`);
  }
  return value;
}

function stepXorshift32(state: number): number {
  let x = state >>> 0;
  x = (x ^ (x << 13)) >>> 0;
  x = (x ^ (x >>> 17)) >>> 0;
  x = (x ^ (x << 5)) >>> 0;
  return x >>> 0;
}

function fnv1a32(input: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < input.length; index += 1) {
    const code = input.charCodeAt(index);
    if (code > 0x7f) {
      throw new RngError("rng key encoding accepts ASCII characters only");
    }
    hash = (hash ^ code) >>> 0;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

function mix32(value: number): number {
  let x = value >>> 0;
  x = (x ^ (x >>> 16)) >>> 0;
  x = Math.imul(x, 0x7feb352d) >>> 0;
  x = (x ^ (x >>> 15)) >>> 0;
  x = Math.imul(x, 0x846ca68b) >>> 0;
  x = (x ^ (x >>> 16)) >>> 0;
  return x >>> 0;
}

export function deriveStreamSeed(
  matchSeed: number,
  streamName: RngStreamName,
): number {
  const root = assertUint32(matchSeed, "matchSeed");
  if (!(RNG_STREAM_NAMES as readonly string[]).includes(streamName)) {
    throw new RngError(`unknown rng stream: ${String(streamName)}`);
  }
  const descriptor = `${PRNG_VERSION}|stream|${root}|${streamName}`;
  let seed = fnv1a32(descriptor);
  seed = mix32((seed ^ root) >>> 0);
  if (seed === 0) {
    seed = mix32((0x9e3779b9 ^ root) >>> 0);
  }
  if (seed === 0) {
    seed = 0x6d2b79f5;
  }
  return seed >>> 0;
}

export class Xorshift32Stream {
  readonly algorithm = PRNG_ALGORITHM;
  readonly version = PRNG_VERSION;
  private state: number;
  private rawDraws: number;

  constructor(seed: number, rawDraws = 0) {
    if (!isUint32(seed) || seed === 0) {
      throw new RngError("xorshift32 initial state must be a non-zero uint32");
    }
    if (!Number.isSafeInteger(rawDraws) || rawDraws < 0) {
      throw new RngError("rawDraws must be a non-negative safe integer");
    }
    this.state = seed >>> 0;
    this.rawDraws = rawDraws;
  }

  get consumption(): number {
    return this.rawDraws;
  }

  getState(): number {
    return this.state;
  }

  nextUint32(): number {
    this.state = stepXorshift32(this.state);
    this.rawDraws += 1;
    return this.state;
  }

  nextNonZeroUint32(): number {
    for (;;) {
      const value = this.nextUint32();
      if (value !== 0) {
        return value;
      }
    }
  }

  snapshot(): RngStreamSnapshot {
    return Object.freeze({
      algorithm: PRNG_ALGORITHM,
      version: PRNG_VERSION,
      state: this.state,
      draws: this.rawDraws,
    });
  }

  clone(): Xorshift32Stream {
    return new Xorshift32Stream(this.state, this.rawDraws);
  }
}

export interface RngStreamSnapshot {
  readonly algorithm: typeof PRNG_ALGORITHM;
  readonly version: typeof PRNG_VERSION;
  readonly state: number;
  readonly draws: number;
}

export interface MatchRngSnapshot {
  readonly algorithm: typeof PRNG_ALGORITHM;
  readonly version: typeof PRNG_VERSION;
  readonly matchSeed: number;
  readonly streams: Readonly<Record<RngStreamName, RngStreamSnapshot>>;
}

export class MatchRandomStreams {
  readonly algorithm = PRNG_ALGORITHM;
  readonly version = PRNG_VERSION;
  readonly matchSeed: number;
  private readonly streams: Record<RngStreamName, Xorshift32Stream>;

  constructor(matchSeed: number) {
    this.matchSeed = assertUint32(matchSeed, "matchSeed");
    const streams = {} as Record<RngStreamName, Xorshift32Stream>;
    for (const name of RNG_STREAM_NAMES) {
      streams[name] = new Xorshift32Stream(
        deriveStreamSeed(this.matchSeed, name),
      );
    }
    this.streams = streams;
  }

  get(name: RngStreamName): Xorshift32Stream {
    return this.streams[name];
  }

  draw(side: RngSide): Xorshift32Stream {
    return this.streams[`${side}.draw`];
  }

  tech(side: RngSide): Xorshift32Stream {
    return this.streams[`${side}.tech`];
  }

  drops(): Xorshift32Stream {
    return this.streams.drops;
  }

  snapshot(): MatchRngSnapshot {
    const streams = {} as Record<RngStreamName, RngStreamSnapshot>;
    for (const name of RNG_STREAM_NAMES) {
      streams[name] = this.streams[name].snapshot();
    }
    return {
      algorithm: PRNG_ALGORITHM,
      version: PRNG_VERSION,
      matchSeed: this.matchSeed,
      streams,
    };
  }
}

export interface WeightedEntry<T> {
  readonly id: string;
  readonly weight: number;
  readonly value: T;
}

export interface WeightedSelection<T> {
  readonly id: string;
  readonly weight: number;
  readonly value: T;
}

function compareCodeUnits(left: string, right: string): number {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

export function sampleWeighted<T>(
  stream: Xorshift32Stream,
  entries: readonly WeightedEntry<T>[],
): WeightedSelection<T> {
  if (entries.length === 0) {
    throw new RngError("weighted sample pool must not be empty");
  }
  const seen = new Set<string>();
  for (const entry of entries) {
    if (typeof entry.id !== "string" || entry.id.length === 0) {
      throw new RngError("weighted sample entry id must be a non-empty string");
    }
    if (seen.has(entry.id)) {
      throw new RngError(`duplicate weighted sample id: ${entry.id}`);
    }
    seen.add(entry.id);
    if (
      !Number.isSafeInteger(entry.weight) ||
      entry.weight < 0 ||
      entry.weight > WEIGHTED_SAMPLE_RANGE
    ) {
      throw new RngError(
        `weighted sample weight for ${entry.id} must be an integer in [0, 2^32-1]`,
      );
    }
  }
  const ordered = [...entries]
    .filter((entry) => entry.weight > 0)
    .sort((left, right) => compareCodeUnits(left.id, right.id));
  if (ordered.length === 0) {
    throw new RngError("weighted sample pool has zero total weight");
  }
  let totalWeight = 0;
  for (const entry of ordered) {
    totalWeight += entry.weight;
    if (!Number.isSafeInteger(totalWeight)) {
      throw new RngError("weighted sample total weight exceeds safe integer");
    }
  }
  if (totalWeight > WEIGHTED_SAMPLE_RANGE) {
    throw new RngError("weighted sample total weight must be <= 2^32-1");
  }

  const bucket = Math.floor(WEIGHTED_SAMPLE_RANGE / totalWeight);
  const limit = bucket * totalWeight;
  for (;;) {
    const raw = stream.nextUint32();
    if (raw === 0) {
      continue;
    }
    const mapped = raw - 1;
    if (mapped >= limit) {
      continue;
    }
    const target = Math.floor(mapped / bucket);
    let cumulative = 0;
    for (const entry of ordered) {
      cumulative += entry.weight;
      if (target < cumulative) {
        return Object.freeze({
          id: entry.id,
          weight: entry.weight,
          value: entry.value,
        });
      }
    }
  }
}

export function createMatchRandomStreams(matchSeed: number): MatchRandomStreams {
  return new MatchRandomStreams(matchSeed);
}
