import { fail, ok } from "../types.ts";
import type {
  PlatformFailureCode,
  PlatformResult,
} from "../types.ts";
import type { LoadedImage, ResourceHost } from "../../assets/types.ts";

export interface LocalResourceHost extends ResourceHost {
  registerFile(path: string, bytes: Uint8Array | string): void;
  registerImage(path: string, image?: { width?: number; height?: number; source?: unknown }): void;
  failNextLoadImage(
    code: PlatformFailureCode,
    message?: string,
  ): void;
  failNextReadBytes(
    code: PlatformFailureCode,
    message?: string,
  ): void;
  clearInjected(): void;
}

function encodeText(value: string): Uint8Array {
  const bytes: number[] = [];
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 0x7f) {
      bytes.push(code);
    } else if (code <= 0x7ff) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else {
      bytes.push(
        0xe0 | (code >> 12),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
    }
  }
  return Uint8Array.from(bytes);
}

export function createLocalResourceHost(): LocalResourceHost {
  const files = new Map<string, Uint8Array>();
  const images = new Map<string, LoadedImage>();
  const imageFailures: PlatformResult<LoadedImage>[] = [];
  const readFailures: PlatformResult<Uint8Array>[] = [];

  const nextFailure = <T>(
    queue: PlatformResult<T>[],
  ): PlatformResult<T> | null => {
    const next = queue.shift();
    return next ?? null;
  };

  return {
    registerFile(path, bytes) {
      files.set(
        path,
        typeof bytes === "string" ? encodeText(bytes) : bytes,
      );
    },
    registerImage(path, image = {}) {
      images.set(path, {
        path,
        width: image.width,
        height: image.height,
        source: image.source,
      });
    },
    failNextLoadImage(code, message = `injected ${code} for image load`) {
      imageFailures.push(fail(code, message));
    },
    failNextReadBytes(code, message = `injected ${code} for file read`) {
      readFailures.push(fail(code, message));
    },
    clearInjected() {
      imageFailures.length = 0;
      readFailures.length = 0;
    },
    loadImage(path) {
      const injected = nextFailure(imageFailures);
      if (injected) {
        return Promise.resolve(injected);
      }
      const image = images.get(path);
      if (!image) {
        return Promise.resolve(fail("failed", `image is not registered: ${path}`));
      }
      return Promise.resolve(ok(image));
    },
    readBytes(path) {
      const injected = nextFailure(readFailures);
      if (injected) {
        return injected;
      }
      const bytes = files.get(path);
      if (!bytes) {
        return fail("failed", `file is not registered: ${path}`);
      }
      return ok(bytes);
    },
  };
}
