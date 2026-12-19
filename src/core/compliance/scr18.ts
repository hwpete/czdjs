import type { PlatformFailureCode } from "../../platform/types.ts";

export const SCR18_SCREEN_ID = "SCR-18" as const;
export const SCR18_PAGE_ID = "SCR-18" as const;
export const SCR18_STATE_ID = "SCR18-P01" as const;
export const SCR18_TITLE = "实名认证 / 防沉迷";
export const SCR18_CARD_LABEL = "平台托管组件";
export const SCR18_PLACEHOLDER_TEXT = "调用平台组件，本稿略";
export const SCR18_DECLARATION =
  "不自绘身份表单、不采集证件信息；未成年人时段/时长/宵禁按平台实时规则执行，不写死时段。";
export const SCR18_ACTION_LABEL = "调用平台组件";
export const SCR18_RETRY_LABEL = "重试";
export const SCR18_RETURN_LABEL = "返回";
export const SCR18_CERTIFIED_TEXT = "平台组件已返回：实名认证成功";
export const SCR18_DEGRADED_TITLE = "未获得平台实名结果";
export const SCR18_OWNER_NOTE =
  "平台规则、资质与接入参数由发行/合规（HuangWei 暂代）提供；真实结果以平台环境为准。";

export function describeComplianceFailure(
  code: PlatformFailureCode,
  message: string,
): string {
  const suffix = message.trim().length > 0 ? `（${message.trim()}）` : "";
  switch (code) {
    case "cancelled":
      return `已取消平台组件调用，未获得实名结果；可重试或返回。${suffix}`;
    case "no_permission":
      return `平台组件被拒绝或权限不足，未获得实名结果；可重试或返回。${suffix}`;
    case "unavailable":
      return `当前环境暂不支持平台实名/防沉迷组件，未获得实名结果；可重试或返回。${suffix}`;
    case "timeout":
      return `平台组件响应超时，未获得实名结果；可重试。${suffix}`;
    case "failed":
    default:
      return `平台组件调用失败，未获得实名结果；可重试。${suffix}`;
  }
}
