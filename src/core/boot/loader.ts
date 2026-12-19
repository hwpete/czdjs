import {
  BOOT_ERROR_CODE_RESOURCE,
  BOOT_ERROR_CODE_SAVE_CORRUPT,
  BOOT_ERROR_CODE_SAVE_IO,
  BOOT_ERROR_CODE_SAVE_VERSION,
  BOOT_FAILURE_REASON,
  BOOT_FAILURE_REASON_LOAD,
  BOOT_SAVE_FAILURE_REASON,
  BOOT_VERSION_MIGRATION_REASON,
  BOOT_VERSION_UPGRADE_REASON,
} from "./constants.ts";

export type BootLoadResult =
  | {
      readonly ok: true;
      readonly teachingCompleted: boolean;
    }
  | {
      readonly ok: false;
      readonly kind: "failure" | "version_incompatible";
      readonly reason: string;
      readonly errorCode: string;
      readonly detail: string;
    };

export interface BootResourceSummaryLike {
  readonly failed: readonly {
    readonly code?: string;
    readonly id?: string;
    readonly message?: string;
  }[];
}

export interface BootSaveStateLike {
  readonly status: string;
  readonly save?: {
    readonly teaching?: {
      readonly completed?: boolean;
    };
  };
}

export interface BootSaveLoadResultLike {
  readonly ok: boolean;
  readonly value?: BootSaveStateLike;
  readonly code?: string;
  readonly message?: string;
}

export interface BootLoadSources {
  readonly resources?: {
    loadAll(): Promise<BootResourceSummaryLike>;
  };
  readonly save?: {
    load(): BootSaveLoadResultLike;
  };
}

function failure(
  kind: "failure" | "version_incompatible",
  reason: string,
  errorCode: string,
  detail: string,
): BootLoadResult {
  return Object.freeze({ ok: false as const, kind, reason, errorCode, detail });
}

export async function runBootLoad(
  sources: BootLoadSources,
): Promise<BootLoadResult> {
  if (sources.resources) {
    let summary: BootResourceSummaryLike;
    try {
      summary = await sources.resources.loadAll();
    } catch (error) {
      return failure(
        "failure",
        BOOT_FAILURE_REASON_LOAD,
        BOOT_ERROR_CODE_RESOURCE,
        error instanceof Error ? error.message : String(error),
      );
    }
    if (summary.failed.length > 0) {
      const first = summary.failed[0];
      const detail = [
        first.code ?? "load_failed",
        first.id ?? "",
        first.message ?? "",
      ]
        .filter((part) => part.length > 0)
        .join(": ");
      return failure(
        "failure",
        BOOT_FAILURE_REASON,
        BOOT_ERROR_CODE_RESOURCE,
        detail,
      );
    }
  }

  if (sources.save) {
    let result: BootSaveLoadResultLike;
    try {
      result = sources.save.load();
    } catch (error) {
      return failure(
        "failure",
        BOOT_SAVE_FAILURE_REASON,
        BOOT_ERROR_CODE_SAVE_IO,
        error instanceof Error ? error.message : String(error),
      );
    }
    if (!result.ok) {
      const code = result.code ?? "unknown";
      const message = result.message ?? "";
      if (code === "migration_failed") {
        return failure(
          "version_incompatible",
          BOOT_VERSION_MIGRATION_REASON,
          BOOT_ERROR_CODE_SAVE_VERSION,
          `${code}: ${message}`,
        );
      }
      if (code === "future_version") {
        return failure(
          "version_incompatible",
          BOOT_VERSION_UPGRADE_REASON,
          BOOT_ERROR_CODE_SAVE_VERSION,
          `${code}: ${message}`,
        );
      }
      return failure(
        "failure",
        BOOT_SAVE_FAILURE_REASON,
        BOOT_ERROR_CODE_SAVE_IO,
        `${code}: ${message}`,
      );
    }
    const state = result.value;
    if (!state) {
      return failure(
        "failure",
        BOOT_SAVE_FAILURE_REASON,
        BOOT_ERROR_CODE_SAVE_IO,
        "save store returned no state",
      );
    }
    if (state.status === "future_version") {
      return failure(
        "version_incompatible",
        BOOT_VERSION_UPGRADE_REASON,
        BOOT_ERROR_CODE_SAVE_VERSION,
        "save status: future_version",
      );
    }
    if (state.status === "corrupt") {
      return failure(
        "failure",
        BOOT_SAVE_FAILURE_REASON,
        BOOT_ERROR_CODE_SAVE_CORRUPT,
        "save status: corrupt",
      );
    }
    return Object.freeze({
      ok: true as const,
      teachingCompleted: state.save?.teaching?.completed === true,
    });
  }

  return Object.freeze({ ok: true as const, teachingCompleted: false });
}
