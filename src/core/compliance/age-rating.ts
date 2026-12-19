export interface AgeRatingIssuerInfo {
  readonly level: string;
  readonly text: string;
  readonly iconAsset: string;
}

export interface AgeRatingPlaceholder {
  readonly status: "pending_issuer" | "provided";
  readonly label: string;
  readonly text: string;
  readonly level: string | null;
  readonly iconAsset: string | null;
  readonly owner: string;
  readonly note: string;
}

export const AGE_RATING_LABEL = "适龄提示";
export const AGE_RATING_PENDING_TEXT =
  "适龄提示 · 待发行合规确认（8+/12+ 复核）";
export const AGE_RATING_OWNER = "发行/合规（HuangWei 暂代）";
export const AGE_RATING_PENDING_NOTE =
  "标准适龄图标与最终等级/文案待发行合规提供；上线前使用平台/CADPA 标准图标与文案，不自创样式。";

function nonEmpty(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function resolveAgeRatingPlaceholder(
  provided?: Partial<AgeRatingIssuerInfo> | null,
): AgeRatingPlaceholder {
  const level = nonEmpty(provided?.level);
  const text = nonEmpty(provided?.text);
  const iconAsset = nonEmpty(provided?.iconAsset);
  if (level !== null && text !== null && iconAsset !== null) {
    return Object.freeze({
      status: "provided" as const,
      label: AGE_RATING_LABEL,
      text,
      level,
      iconAsset,
      owner: AGE_RATING_OWNER,
      note: "使用发行合规确认的等级、文案与平台/CADPA 标准图标。",
    });
  }
  return Object.freeze({
    status: "pending_issuer" as const,
    label: AGE_RATING_LABEL,
    text: AGE_RATING_PENDING_TEXT,
    level: null,
    iconAsset: null,
    owner: AGE_RATING_OWNER,
    note: AGE_RATING_PENDING_NOTE,
  });
}
