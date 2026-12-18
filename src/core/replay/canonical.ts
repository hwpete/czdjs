import { sha256Hex } from "./sha256.ts";

export type CanonicalValue =
  | null
  | boolean
  | string
  | number
  | readonly CanonicalValue[]
  | { readonly [key: string]: CanonicalValue };

export class CanonicalSerializationError extends Error {
  readonly path: string;

  constructor(reason: string, path: string) {
    super(`${reason} at ${path}`);
    this.name = "CanonicalSerializationError";
    this.path = path;
  }
}

export function canonicalSerialize(value: unknown): string {
  const active = new Set<object>();

  const serialize = (current: unknown, path: string): string => {
    if (current === null) {
      return "null";
    }
    if (typeof current === "boolean") {
      return current ? "true" : "false";
    }
    if (typeof current === "string") {
      return JSON.stringify(current);
    }
    if (typeof current === "number") {
      if (!Number.isFinite(current) || !Number.isSafeInteger(current)) {
        throw new CanonicalSerializationError(
          "number must be a finite safe integer",
          path,
        );
      }
      return current === 0 ? "0" : String(current);
    }
    if (typeof current !== "object") {
      throw new CanonicalSerializationError(
        `unsupported value type ${typeof current}`,
        path,
      );
    }
    if (active.has(current)) {
      throw new CanonicalSerializationError("cyclic reference", path);
    }
    active.add(current);
    try {
      if (Array.isArray(current)) {
        const items: string[] = [];
        for (let index = 0; index < current.length; index += 1) {
          items.push(serialize(current[index], `${path}[${index}]`));
        }
        return `[${items.join(",")}]`;
      }
      const prototype = Object.getPrototypeOf(current);
      if (prototype !== Object.prototype && prototype !== null) {
        throw new CanonicalSerializationError(
          "only plain objects are supported",
          path,
        );
      }
      const record = current as Record<string, unknown>;
      const keys = Object.keys(record).sort();
      const parts: string[] = [];
      for (const key of keys) {
        parts.push(
          `${JSON.stringify(key)}:${serialize(record[key], `${path}.${key}`)}`,
        );
      }
      return `{${parts.join(",")}}`;
    } finally {
      active.delete(current);
    }
  };

  return serialize(value, "$");
}

export function canonicalDigest(value: unknown): string {
  return sha256Hex(canonicalSerialize(value));
}
