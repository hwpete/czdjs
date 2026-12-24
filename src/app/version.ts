declare const __APP_VERSION__: string | undefined;

export function readClientVersion(): string | null {
  try {
    if (
      typeof __APP_VERSION__ === "string" &&
      __APP_VERSION__.trim().length > 0
    ) {
      return __APP_VERSION__.trim();
    }
  } catch {
    // Build-time version constant is not defined in this runtime.
  }
  return null;
}

export const APP_VERSION: string | null = readClientVersion();
