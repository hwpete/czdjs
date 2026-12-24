import { fail } from "./types.ts";
import type {
  Platform,
  PlatformClipboardApi,
  PlatformResult,
} from "./types.ts";

export function createPlatformClipboard(platform: Platform): PlatformClipboardApi {
  const api = platform.clipboard;
  if (!api) {
    return {
      setText(): Promise<PlatformResult<void>> {
        return Promise.resolve(
          fail("unavailable", "platform clipboard unavailable"),
        );
      },
    };
  }
  return api;
}
