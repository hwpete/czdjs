import { fail, ok } from "../platform/types.ts";
import type {
  Platform,
  PlatformFailure,
  PlatformRealNameStatus,
  PlatformResult,
  PlatformSubscription,
  PlatformUserProfile,
} from "../platform/types.ts";

export type PlatformDegradeCapability =
  | "profile"
  | "compliance"
  | "back"
  | "storage";

export interface PlatformDegradeRecord {
  readonly capability: PlatformDegradeCapability;
  readonly operation: string;
  readonly code: string;
  readonly message: string;
  readonly userMessage: string | null;
  readonly at: number;
}

export interface PlatformCapabilitiesOptions {
  readonly now?: () => number;
  readonly onDegrade?: (record: PlatformDegradeRecord) => void;
}

export interface PlayerIdentityFallback {
  readonly nickname: string;
  readonly avatarUrl?: string | null;
}

export interface PlayerIdentity {
  readonly source: "platform" | "local_default";
  readonly nickname: string;
  readonly avatarUrl: string | null;
  readonly failure: PlatformFailure | null;
}

export interface PlatformCapabilities {
  resolvePlayerIdentity(
    fallback: PlayerIdentityFallback,
  ): Promise<PlayerIdentity>;
  checkRealNameStatus(): Promise<PlatformResult<PlatformRealNameStatus>>;
  requestRealNameAuth(): Promise<PlatformResult<void>>;
  bindBack(listener: () => void): PlatformResult<PlatformSubscription>;
  recordStorageFailure(
    operation: string,
    failure: PlatformFailure,
  ): PlatformDegradeRecord;
  getDegradations(): readonly PlatformDegradeRecord[];
}

export function describeStorageFailure(failure: PlatformFailure): string {
  const lower = failure.message.toLowerCase();
  if (
    lower.includes("quota") ||
    lower.includes("exceed") ||
    lower.includes("no space") ||
    lower.includes("storage limit") ||
    lower.includes("存储空间") ||
    failure.message.includes("空间不足") ||
    failure.message.includes("配额")
  ) {
    return "存储空间不足，请清理后重试";
  }
  return "进度暂不可保存，请重试";
}

function userMessageForProfile(failure: PlatformFailure): string {
  if (failure.code === "no_permission" || failure.code === "cancelled") {
    return "未授权平台头像昵称，已使用本地默认资料";
  }
  return "平台头像昵称暂不可用，已使用本地默认资料";
}

function userMessageForCompliance(failure: PlatformFailure): string {
  switch (failure.code) {
    case "cancelled":
      return "已取消平台组件调用";
    case "no_permission":
      return "平台组件被拒绝或权限不足";
    case "unavailable":
      return "当前环境暂不支持平台组件";
    case "timeout":
      return "平台组件响应超时";
    case "failed":
    default:
      return "平台组件调用失败";
  }
}

export function createPlatformCapabilities(
  platform: Platform,
  options: PlatformCapabilitiesOptions = {},
): PlatformCapabilities {
  const now = options.now ?? Date.now;
  const degradations: PlatformDegradeRecord[] = [];

  const record = (
    capability: PlatformDegradeCapability,
    operation: string,
    failure: PlatformFailure,
    userMessage: string | null,
  ): PlatformDegradeRecord => {
    const entry: PlatformDegradeRecord = Object.freeze({
      capability,
      operation,
      code: failure.code,
      message: failure.message,
      userMessage,
      at: now(),
    });
    degradations.push(entry);
    options.onDegrade?.(entry);
    return entry;
  };

  return {
    async resolvePlayerIdentity(fallback) {
      let result: PlatformResult<PlatformUserProfile>;
      try {
        result = await platform.profile.getUserProfile();
      } catch (error) {
        result = fail(
          "failed",
          error instanceof Error ? error.message : String(error),
        );
      }
      if (result.ok) {
        return Object.freeze({
          source: "platform" as const,
          nickname: result.value.nickName,
          avatarUrl: result.value.avatarUrl,
          failure: null,
        });
      }
      record(
        "profile",
        "getUserProfile",
        result,
        userMessageForProfile(result),
      );
      return Object.freeze({
        source: "local_default" as const,
        nickname: fallback.nickname,
        avatarUrl: fallback.avatarUrl ?? null,
        failure: result,
      });
    },

    async checkRealNameStatus() {
      let result: PlatformResult<PlatformRealNameStatus>;
      try {
        result = await platform.compliance.getRealNameStatus();
      } catch (error) {
        result = fail(
          "failed",
          error instanceof Error ? error.message : String(error),
        );
      }
      if (!result.ok) {
        record(
          "compliance",
          "getRealNameStatus",
          result,
          userMessageForCompliance(result),
        );
      }
      return result;
    },

    async requestRealNameAuth() {
      let result: PlatformResult<void>;
      try {
        result = await platform.compliance.requestRealNameAuth();
      } catch (error) {
        result = fail(
          "failed",
          error instanceof Error ? error.message : String(error),
        );
      }
      if (!result.ok) {
        record(
          "compliance",
          "requestRealNameAuth",
          result,
          userMessageForCompliance(result),
        );
        return result;
      }
      return ok(undefined);
    },

    bindBack(listener) {
      let result: PlatformResult<PlatformSubscription>;
      try {
        result = platform.lifecycle.onBack(listener);
      } catch (error) {
        result = fail(
          "failed",
          error instanceof Error ? error.message : String(error),
        );
      }
      if (!result.ok) {
        record("back", "onBack", result, null);
      }
      return result;
    },

    recordStorageFailure(operation, failure) {
      return record(
        "storage",
        operation,
        failure,
        describeStorageFailure(failure),
      );
    },

    getDegradations() {
      return Object.freeze([...degradations]);
    },
  };
}
