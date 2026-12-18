import type { Platform } from "../../platform/types.ts";
import {
  SAVE_FORMAT,
  SAVE_SCHEMA_VERSION,
  SAVE_SLOT_KEYS,
  cloneSaveData,
  createDefaultSave,
  inspectRawSave,
  sealEnvelope,
  serializeEnvelope,
  validateSaveData,
} from "./schema.ts";
import type {
  SaveData,
  SaveEnvelope,
  SaveInspection,
  SaveMigrationTable,
  SaveSlot,
} from "./schema.ts";

export type SaveErrorCode =
  | "not_ready"
  | "storage_failed"
  | "write_verify_failed"
  | "confirmation_required"
  | "corrupt_save"
  | "future_version"
  | "migration_failed"
  | "invalid_mutation"
  | "recovery_not_required";

export interface SaveFailure {
  readonly ok: false;
  readonly code: SaveErrorCode;
  readonly message: string;
}

export interface SaveSuccess<T> {
  readonly ok: true;
  readonly value: T;
}

export type SaveResult<T> = SaveSuccess<T> | SaveFailure;

export type SaveStatus =
  | "created"
  | "ready"
  | "migrated"
  | "recovered_backup"
  | "corrupt"
  | "future_version"
  | "cleared";

export interface SlotDiagnostic {
  readonly slot: SaveSlot;
  readonly state: "empty" | "valid" | "corrupt" | "future_version";
  readonly message?: string;
  readonly foundVersion?: number;
}

export interface SaveState {
  readonly status: SaveStatus;
  readonly save: SaveData;
  readonly generation: number;
  readonly activeSlot: SaveSlot | null;
  readonly configVersion: string;
  readonly settledMatchIds: readonly string[];
  readonly hasPersistedSave: boolean;
  readonly notice: string | null;
  readonly diagnostics: readonly SlotDiagnostic[];
}

export interface SaveWriteValue {
  readonly save: SaveData;
  readonly generation: number;
  readonly activeSlot: SaveSlot;
  readonly settledMatchIds: readonly string[];
}

export interface SaveMutationValue extends SaveWriteValue {
  readonly applied: boolean;
  readonly duplicate: boolean;
}

export interface SaveStoreOptions {
  readonly configVersion: string;
  readonly migrations?: SaveMigrationTable;
  readonly random?: () => number;
}

export interface SaveStore {
  load(): SaveResult<SaveState>;
  getState(): SaveState | null;
  update(mutator: (draft: SaveData) => void): SaveResult<SaveWriteValue>;
  settleMatch(
    matchId: string,
    mutator: (draft: SaveData) => void,
  ): SaveResult<SaveMutationValue>;
  clear(confirm: boolean): SaveResult<SaveWriteValue>;
  recover(confirm: boolean): SaveResult<SaveWriteValue>;
}

type SlotRead =
  | { readonly slot: SaveSlot; readonly state: "empty" }
  | { readonly slot: SaveSlot; readonly state: "corrupt"; readonly message: string }
  | { readonly slot: SaveSlot; readonly state: "future_version"; readonly message: string; readonly foundVersion: number }
  | {
      readonly slot: SaveSlot;
      readonly state: "valid";
      readonly envelope: SaveEnvelope;
      readonly migratedFrom: number | null;
    };

function fail(code: SaveErrorCode, message: string): SaveFailure {
  return { ok: false, code, message };
}

function ok<T>(value: T): SaveSuccess<T> {
  return { ok: true, value };
}

function successValue(
  state: SaveState,
  extra?: { applied: boolean; duplicate: boolean },
): SaveWriteValue | SaveMutationValue {
  const base: SaveWriteValue = {
    save: cloneSaveData(state.save),
    generation: state.generation,
    activeSlot: state.activeSlot as SaveSlot,
    settledMatchIds: [...state.settledMatchIds],
  };
  if (extra === undefined) {
    return base;
  }
  return { ...base, ...extra };
}

function validDiagnostics(): readonly SlotDiagnostic[] {
  return [
    { slot: "a", state: "valid" },
    { slot: "b", state: "valid" },
  ];
}

export function createSaveStore(
  platform: Platform,
  options: SaveStoreOptions,
): SaveStore {
  const configVersion = options.configVersion;
  const migrations = options.migrations ?? {};
  const random = options.random ?? Math.random;
  let state: SaveState | null = null;

  const diagnosticFromRead = (read: SlotRead): SlotDiagnostic => {
    if (read.state === "corrupt") {
      return { slot: read.slot, state: "corrupt", message: read.message };
    }
    if (read.state === "future_version") {
      return {
        slot: read.slot,
        state: "future_version",
        foundVersion: read.foundVersion,
        message: read.message,
      };
    }
    return { slot: read.slot, state: read.state };
  };

  const readSlots = (): SaveResult<readonly [SlotRead, SlotRead]> => {
    const reads: SlotRead[] = [];
    for (const slot of ["a", "b"] as const) {
      const result = platform.storage.getItem(SAVE_SLOT_KEYS[slot]);
      if (!result.ok) {
        return fail(
          "storage_failed",
          `storage.getItem(${slot}) failed: ${result.message}`,
        );
      }
      if (result.value === null) {
        reads.push({ slot, state: "empty" });
        continue;
      }
      const inspection: SaveInspection = inspectRawSave(
        result.value,
        migrations,
      );
      if (inspection.state === "valid") {
        reads.push({
          slot,
          state: "valid",
          envelope: inspection.envelope,
          migratedFrom: inspection.migratedFrom,
        });
      } else if (inspection.state === "future_version") {
        reads.push({
          slot,
          state: "future_version",
          message: inspection.message,
          foundVersion: inspection.foundVersion,
        });
      } else {
        reads.push({
          slot,
          state: "corrupt",
          message: inspection.message,
        });
      }
    }
    return ok([reads[0] as SlotRead, reads[1] as SlotRead]);
  };

  const writeVerified = (
    slot: SaveSlot,
    envelope: SaveEnvelope,
  ): SaveResult<undefined> => {
    const raw = serializeEnvelope(envelope);
    const key = SAVE_SLOT_KEYS[slot];
    const written = platform.storage.setItem(key, raw);
    if (!written.ok) {
      return fail(
        "storage_failed",
        `storage.setItem(${slot}) failed: ${written.message}`,
      );
    }
    const readBack = platform.storage.getItem(key);
    if (!readBack.ok) {
      return fail(
        "storage_failed",
        `storage.getItem(${slot}) verify failed: ${readBack.message}`,
      );
    }
    if (readBack.value !== raw) {
      return fail(
        "write_verify_failed",
        `slot ${slot} read-back does not match written payload`,
      );
    }
    const inspected = inspectRawSave(readBack.value, migrations);
    if (
      inspected.state !== "valid" ||
      inspected.migratedFrom !== null ||
      inspected.envelope.generation !== envelope.generation ||
      inspected.envelope.digest !== envelope.digest ||
      inspected.envelope.config_version !== envelope.config_version
    ) {
      return fail(
        "write_verify_failed",
        `slot ${slot} read-back failed integrity verification`,
      );
    }
    return ok(undefined);
  };

  const load = (): SaveResult<SaveState> => {
    const slotsResult = readSlots();
    if (!slotsResult.ok) {
      return slotsResult;
    }
    const [readA, readB] = slotsResult.value;
    const diagnostics = [diagnosticFromRead(readA), diagnosticFromRead(readB)];

    const futureRead = [readA, readB].find(
      (read) => read.state === "future_version",
    );
    if (futureRead && futureRead.state === "future_version") {
      state = {
        status: "future_version",
        save: createDefaultSave({ random }),
        generation: 0,
        activeSlot: null,
        configVersion,
        settledMatchIds: [],
        hasPersistedSave: false,
        notice: "检测到更高版本存档，请升级应用后再试；当前使用安全默认档案",
        diagnostics,
      };
      return ok(state);
    }

    const validReads = [readA, readB].filter(
      (read): read is Extract<SlotRead, { state: "valid" }> =>
        read.state === "valid",
    );
    let winner: Extract<SlotRead, { state: "valid" }> | null = null;
    for (const read of validReads) {
      if (winner === null || read.envelope.generation > winner.envelope.generation) {
        winner = read;
      }
    }

    if (winner !== null) {
      const otherSlot: SaveSlot = winner.slot === "a" ? "b" : "a";
      if (winner.migratedFrom !== null) {
        const nextGeneration = winner.envelope.generation + 1;
        if (!Number.isSafeInteger(nextGeneration)) {
          return fail("migration_failed", "save generation overflow");
        }
        let migratedData: SaveData;
        try {
          migratedData = validateSaveData(winner.envelope.data);
        } catch (error) {
          return fail(
            "migration_failed",
            error instanceof Error ? error.message : String(error),
          );
        }
        let sealed: SaveEnvelope;
        try {
          sealed = sealEnvelope(
            configVersion,
            nextGeneration,
            migratedData,
            winner.envelope.settled_match_ids,
          );
        } catch (error) {
          return fail(
            "migration_failed",
            error instanceof Error ? error.message : String(error),
          );
        }
        const written = writeVerified(otherSlot, sealed);
        if (!written.ok) {
          return written;
        }
        state = {
          status: "migrated",
          save: cloneSaveData(sealed.data),
          generation: sealed.generation,
          activeSlot: otherSlot,
          configVersion,
          settledMatchIds: [...sealed.settled_match_ids],
          hasPersistedSave: true,
          notice: `.save migrated from version ${winner.migratedFrom}`,
          diagnostics: validDiagnostics(),
        };
        return ok(state);
      }
      const hasCorrupt = diagnostics.some((diag) => diag.state === "corrupt");
      state = {
        status: hasCorrupt ? "recovered_backup" : "ready",
        save: cloneSaveData(winner.envelope.data),
        generation: winner.envelope.generation,
        activeSlot: winner.slot,
        configVersion,
        settledMatchIds: [...winner.envelope.settled_match_ids],
        hasPersistedSave: true,
        notice: hasCorrupt
          ? "本地进度读取失败，已使用安全备份进度"
          : null,
        diagnostics,
      };
      return ok(state);
    }

    const hasCorrupt = diagnostics.some((diag) => diag.state === "corrupt");
    if (hasCorrupt) {
      state = {
        status: "corrupt",
        save: createDefaultSave({ random }),
        generation: 0,
        activeSlot: null,
        configVersion,
        settledMatchIds: [],
        hasPersistedSave: false,
        notice: "本地进度读取失败，已使用安全默认进度",
        diagnostics,
      };
      return ok(state);
    }

    const defaultEnvelope = sealEnvelope(
      configVersion,
      1,
      createDefaultSave({ random }),
      [],
    );
    const written = writeVerified("a", defaultEnvelope);
    if (!written.ok) {
      return written;
    }
    state = {
      status: "created",
      save: cloneSaveData(defaultEnvelope.data),
      generation: 1,
      activeSlot: "a",
      configVersion,
      settledMatchIds: [],
      hasPersistedSave: true,
      notice: null,
      diagnostics: [
        { slot: "a", state: "valid" },
        { slot: "b", state: "empty" },
      ],
    };
    return ok(state);
  };

  const requireWritable = (): SaveFailure | null => {
    if (state === null) {
      return fail("not_ready", "save store has not been loaded");
    }
    if (state.status === "corrupt") {
      return fail(
        "corrupt_save",
        "save is corrupt; recover(true) requires explicit player confirmation",
      );
    }
    if (state.status === "future_version") {
      return fail(
        "future_version",
        "save was written by a newer version; recover(true) requires explicit player confirmation",
      );
    }
    if (!state.hasPersistedSave || state.activeSlot === null) {
      return fail("corrupt_save", "no persisted save is available");
    }
    return null;
  };

  const commitWrite = (
    base: SaveState,
    targetSlot: SaveSlot,
    envelope: SaveEnvelope,
    status: SaveStatus,
    notice: string | null,
  ): SaveState => ({
    status,
    save: cloneSaveData(envelope.data),
    generation: envelope.generation,
    activeSlot: targetSlot,
    configVersion,
    settledMatchIds: [...envelope.settled_match_ids],
    hasPersistedSave: true,
    notice,
    diagnostics: validDiagnostics(),
  });

  const performMutation = (
    mutator: (draft: SaveData) => void,
    extraMatchId?: string,
  ): SaveResult<SaveMutationValue | SaveWriteValue> => {
    const base = state;
    if (base === null) {
      return fail("not_ready", "save store has not been loaded");
    }
    const blocked = requireWritable();
    if (blocked !== null) {
      return blocked;
    }
    const draft = cloneSaveData(base.save);
    try {
      mutator(draft);
    } catch (error) {
      return fail(
        "invalid_mutation",
        error instanceof Error ? error.message : String(error),
      );
    }
    if (draft.save_version !== SAVE_SCHEMA_VERSION) {
      return fail("invalid_mutation", "save_version must not be changed");
    }
    try {
      validateSaveData(draft);
    } catch (error) {
      return fail(
        "invalid_mutation",
        error instanceof Error ? error.message : String(error),
      );
    }
    const nextGeneration = base.generation + 1;
    if (!Number.isSafeInteger(nextGeneration)) {
      return fail("invalid_mutation", "save generation overflow");
    }
    const settled = extraMatchId === undefined
      ? base.settledMatchIds
      : [...base.settledMatchIds, extraMatchId];
    let sealed: SaveEnvelope;
    try {
      sealed = sealEnvelope(configVersion, nextGeneration, draft, settled);
    } catch (error) {
      return fail(
        "invalid_mutation",
        error instanceof Error ? error.message : String(error),
      );
    }
    const targetSlot: SaveSlot = base.activeSlot === "a" ? "b" : "a";
    const written = writeVerified(targetSlot, sealed);
    if (!written.ok) {
      return written;
    }
    state = commitWrite(base, targetSlot, sealed, "ready", null);
    if (extraMatchId === undefined) {
      return ok(successValue(state));
    }
    return ok(successValue(state, { applied: true, duplicate: false }));
  };

  const resetWithConfirmation = (
    confirm: boolean,
  ): SaveResult<SaveWriteValue> => {
    if (confirm !== true) {
      return fail(
        "confirmation_required",
        "clearing or rebuilding a local save requires explicit confirmation",
      );
    }
    const base = state;
    const fresh = createDefaultSave({ random });
    if (
      base !== null &&
      base.hasPersistedSave &&
      base.activeSlot !== null &&
      (base.status === "ready" ||
        base.status === "created" ||
        base.status === "migrated" ||
        base.status === "recovered_backup" ||
        base.status === "cleared")
    ) {
      const nextGeneration = base.generation + 1;
      if (!Number.isSafeInteger(nextGeneration)) {
        return fail("storage_failed", "save generation overflow");
      }
      const sealed = sealEnvelope(configVersion, nextGeneration, fresh, []);
      const previousSlot = base.activeSlot;
      const targetSlot: SaveSlot = previousSlot === "a" ? "b" : "a";
      const first = writeVerified(targetSlot, sealed);
      if (!first.ok) {
        return first;
      }
      // Best effort: overwrite the previous slot so pre-clear progress
      // cannot be selected again as a higher-generation backup.
      writeVerified(previousSlot, sealed);
      state = commitWrite(base, targetSlot, sealed, "cleared", null);
      return ok(successValue(state));
    }
    const sealed = sealEnvelope(configVersion, 1, fresh, []);
    const first = writeVerified("a", sealed);
    if (!first.ok) {
      return first;
    }
    writeVerified("b", sealed);
    const baseState: SaveState = {
      status: "cleared",
      save: cloneSaveData(sealed.data),
      generation: 1,
      activeSlot: "a",
      configVersion,
      settledMatchIds: [],
      hasPersistedSave: true,
      notice: null,
      diagnostics: validDiagnostics(),
    };
    state = baseState;
    return ok(successValue(state));
  };

  return {
    load,
    getState() {
      return state;
    },
    update(mutator) {
      const mutated = performMutation(mutator);
      if (!mutated.ok) {
        return mutated;
      }
      return ok(mutated.value as SaveWriteValue);
    },
    settleMatch(matchId, mutator) {
      if (typeof matchId !== "string" || matchId.length === 0) {
        return fail("invalid_mutation", "matchId must be a non-empty string");
      }
      if (state === null) {
        return fail("not_ready", "save store has not been loaded");
      }
      if (state.status === "corrupt") {
        return fail(
          "corrupt_save",
          "save is corrupt; recover(true) requires explicit player confirmation",
        );
      }
      if (state.status === "future_version") {
        return fail(
          "future_version",
          "save was written by a newer version; recover(true) requires explicit player confirmation",
        );
      }
      if (state.settledMatchIds.includes(matchId)) {
        const duplicateValue: SaveMutationValue = {
          save: cloneSaveData(state.save),
          generation: state.generation,
          activeSlot: state.activeSlot as SaveSlot,
          settledMatchIds: [...state.settledMatchIds],
          applied: false,
          duplicate: true,
        };
        return ok(duplicateValue);
      }
      const result = performMutation(mutator, matchId);
      if (!result.ok) {
        return result;
      }
      return ok(result.value as SaveMutationValue);
    },
    clear(confirm) {
      return resetWithConfirmation(confirm);
    },
    recover(confirm) {
      if (confirm !== true) {
        return fail(
          "confirmation_required",
          "rebuilding a local save requires explicit confirmation",
        );
      }
      if (state === null) {
        return fail("not_ready", "save store has not been loaded");
      }
      if (state.status !== "corrupt" && state.status !== "future_version") {
        return fail(
          "recovery_not_required",
          "current save is already readable; use clear(true) to reset progress",
        );
      }
      return resetWithConfirmation(confirm);
    },
  };
}

export { SAVE_FORMAT, SAVE_SCHEMA_VERSION, SAVE_SLOT_KEYS };
export type { SaveData, SaveEnvelope, SaveSlot };
