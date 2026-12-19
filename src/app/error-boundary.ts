export interface AppErrorRecord {
  readonly source: string;
  readonly message: string;
  readonly at: number;
  readonly count: number;
}

export type GuardResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: AppErrorRecord };

export interface ErrorBoundaryOptions {
  readonly now?: () => number;
  readonly onError?: (error: AppErrorRecord) => void;
}

export interface ErrorBoundary {
  record(source: string, error: unknown): AppErrorRecord;
  guard<T>(source: string, action: () => T): GuardResult<T>;
  getLastError(): AppErrorRecord | null;
  getCount(): number;
  clear(): void;
}

function messageOf(error: unknown): string {
  if (error instanceof Error) {
    return error.message.length > 0 ? error.message : error.name;
  }
  if (typeof error === "string") {
    return error;
  }
  try {
    return String(error);
  } catch {
    return "unknown error";
  }
}

export function createErrorBoundary(
  options: ErrorBoundaryOptions = {},
): ErrorBoundary {
  const now = options.now ?? Date.now;
  let lastError: AppErrorRecord | null = null;
  let count = 0;

  const record = (source: string, error: unknown): AppErrorRecord => {
    count += 1;
    const next: AppErrorRecord = Object.freeze({
      source,
      message: messageOf(error),
      at: now(),
      count,
    });
    lastError = next;
    if (options.onError) {
      try {
        options.onError(next);
      } catch {
        // An error reporter must never break the guarded call site.
      }
    }
    return next;
  };

  return {
    record,
    guard<T>(source: string, action: () => T): GuardResult<T> {
      try {
        return { ok: true, value: action() };
      } catch (error) {
        return { ok: false, error: record(source, error) };
      }
    },
    getLastError() {
      return lastError;
    },
    getCount() {
      return count;
    },
    clear() {
      lastError = null;
    },
  };
}
