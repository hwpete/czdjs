export const BOOT_SCREEN_ID = "SCR-00" as const;
export const BOOT_PAGE_ID = "SCR-00" as const;

export const BOOT_STATE_LOADING = "SCR00-LD01" as const;
export const BOOT_STATE_FAILURE = "SCR00-LD02" as const;
export const BOOT_STATE_VERSION_INCOMPATIBLE = "SCR00-LD03" as const;
export const BOOT_STATE_ROUTING = "SCR00-LD05" as const;

export const BOOT_BRAND_TITLE = "字战三国";
export const BOOT_ART_PLACEHOLDER_LABEL = "品牌插画预留区";
export const BOOT_INFO_PENDING_VALUE = "待发行提供";
export const BOOT_INFO_ITEMS = Object.freeze([
  Object.freeze({ label: "批准文号", value: BOOT_INFO_PENDING_VALUE }),
  Object.freeze({ label: "网络游戏出版号", value: BOOT_INFO_PENDING_VALUE }),
  Object.freeze({ label: "著作权登记号", value: BOOT_INFO_PENDING_VALUE }),
]);
export const BOOT_HEALTH_ADVICE =
  "抵制不良游戏，拒绝盗版游戏。注意自我保护，谨防受骗上当。适度游戏益脑，沉迷游戏伤身。合理安排时间，享受健康生活。";
export const BOOT_LOADING_TEXT = "加载中…（最短展示 3s，完成后自动进入）";
export const BOOT_FAILURE_TITLE = "加载失败";
export const BOOT_FAILURE_REASON = "资源校验未通过，可重试或返回";
export const BOOT_FAILURE_REASON_LOAD = "资源加载失败，可重试或返回";
export const BOOT_SAVE_FAILURE_REASON = "本地存档读取失败，可重试或返回";
export const BOOT_VERSION_TITLE = "版本不兼容";
export const BOOT_VERSION_UPGRADE_REASON =
  "存档版本与当前应用不兼容，请升级应用后重试；不会覆盖旧存档";
export const BOOT_VERSION_MIGRATION_REASON =
  "旧存档迁移失败，请升级应用后重试；不会覆盖旧存档";
export const BOOT_RETRY_LABEL = "重试";
export const BOOT_RETURN_LABEL = "返回";

export const BOOT_MIN_DISPLAY_MS = 3000;
export const BOOT_ENTER_DELAY_MS = 300;
export const BOOT_NO_POPUP_WINDOW_MS = 5000;
export const BOOT_PROGRESS_LOOP_MS = 1600;

export const BOOT_ROUTE_TEACHING = "SCR-11" as const;
export const BOOT_ROUTE_MAIN = "SCR-01" as const;

export const BOOT_ERROR_CODE_RESOURCE = "E-102" as const;
export const BOOT_ERROR_CODE_SAVE_VERSION = "S-101" as const;
export const BOOT_ERROR_CODE_SAVE_IO = "S-102" as const;
export const BOOT_ERROR_CODE_SAVE_CORRUPT = "S-103" as const;

export type BootStateId =
  | typeof BOOT_STATE_LOADING
  | typeof BOOT_STATE_FAILURE
  | typeof BOOT_STATE_VERSION_INCOMPATIBLE
  | typeof BOOT_STATE_ROUTING;
