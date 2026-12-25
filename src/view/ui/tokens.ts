export interface UiPreferences {
  readonly largeText?: boolean;
  readonly highContrast?: boolean;
  readonly reducedMotion?: boolean;
}

export interface ResolvedPreferences {
  readonly largeText: boolean;
  readonly highContrast: boolean;
  readonly reducedMotion: boolean;
}

export interface StrokeTokens {
  readonly l1: number;
  readonly l2: number;
  readonly selected: number;
}

export interface TypographyTokens {
  readonly h1: number;
  readonly h2: number;
  readonly h3: number;
  readonly body: number;
  readonly caption: number;
  readonly micro: number;
  readonly glyphTroop: number;
  readonly glyphGeneral: number;
  readonly glyphSmall: number;
}

export interface MotionTokens {
  readonly page: number;
  readonly press: number;
  readonly glyphSelect: number;
  readonly techConfirm: number;
  readonly push: number;
  readonly settle: number;
  readonly badgeFade: number;
  readonly pulse: boolean;
  readonly pressedScale: number;
}

export interface UiTheme {
  readonly preferences: ResolvedPreferences;
  readonly colors: Readonly<Record<string, string>>;
  readonly typography: TypographyTokens;
  readonly lineHeight: number;
  readonly spacing: readonly number[];
  readonly radius: Readonly<{
    panel: number;
    button: number;
    overlay: number;
    pill: number;
  }>;
  readonly stroke: StrokeTokens;
  readonly motion: MotionTokens;
  readonly touch: Readonly<{
    min: number;
    iconVisual: number;
    iconGap: number;
    capsuleAvoid: number;
    edgeGestureInset: number;
  }>;
  readonly layout: Readonly<{
    pagePadding: number;
    titleBarHeight: number;
    titleBarHeightMain: number;
    modalButtonHeight: number;
    listRowHeight: number;
    glyphCardSize: number;
  }>;
  readonly timings: Readonly<{
    debounce: number;
    toastDefault: number;
  }>;
}

export const COLOR_TOKENS = Object.freeze({
  "bg/base": "#F3E4BD",
  "bg/raised": "#E9D8B4",
  "bg/raised2": "#DECBA4",
  "bg/selected": "#F8EFD6",
  "bg/overlay": "#182B31",
  "line/strong": "#8A7355",
  "line/soft": "#8A7355",
  "line/list": "#C4B18E",
  "text/primary": "#182B31",
  "text/secondary": "#4C4234",
  "text/disabled": "#7B6B55",
  "text/on-primary": "#F8EFD6",
  "action/primary": "#8F463B",
  "state/selected": "#8F463B",
  "accent-soft": "#DEC6A6",
  "decor/gold": "#7A5A1A",
  "ally/blue": "#2F6478",
  "enemy/red": "#8A3B33",
  "sem/success": "#2F6B4F",
  "sem/warning": "#8A6118",
  "sem/danger": "#8E2F27",
  "focus/ring": "#182B31",
  "bar/bronze": "#8A7355",
  "bar/general": "#8F463B",
  "bar/farmer": "#2F6B4F",
});

export const HIGH_CONTRAST_OVERRIDES = Object.freeze({
  "bg/base": "#FBF0D4",
  "bg/raised": "#F0E2C2",
  "bg/raised2": "#E7D5AC",
  "bg/selected": "#FFF7E2",
  "line/strong": "#4A3A28",
  "line/soft": "#6B583E",
  "line/list": "#8B7654",
  "text/primary": "#0B1A1E",
  "text/secondary": "#2F2618",
  "text/disabled": "#5F503C",
  "text/on-primary": "#FFF7E2",
  "action/primary": "#7A2E24",
  "state/selected": "#7A2E24",
  "accent-soft": "#E8C7A0",
  "decor/gold": "#6B4E12",
  "ally/blue": "#1F4C60",
  "enemy/red": "#7A2B22",
  "sem/success": "#1F5A3E",
  "sem/warning": "#6E4A0C",
  "sem/danger": "#7A211A",
  "focus/ring": "#0B1A1E",
  "bar/bronze": "#4A3A28",
  "bar/general": "#7A2E24",
  "bar/farmer": "#1F5A3E",
});

export const OVERLAY_MASK_ALPHA = 0.55;
export const OVERLAY_MASK_TOKEN = COLOR_TOKENS["bg/overlay"];

export const BASE_TYPOGRAPHY: TypographyTokens = Object.freeze({
  h1: 52,
  h2: 42,
  h3: 34,
  body: 28,
  caption: 22,
  micro: 20,
  glyphTroop: 42,
  glyphGeneral: 30,
  glyphSmall: 20,
});

export const LARGE_TEXT_SCALE = 1.25;
export const LARGE_LINE_HEIGHT_SCALE = 1.2;
export const BASE_LINE_HEIGHT = 1.4;

export const SPACING_SCALE = Object.freeze([4, 8, 12, 16, 20, 24, 32]);

export const RADIUS_TOKENS = Object.freeze({
  panel: 4,
  button: 4,
  overlay: 6,
  pill: 999,
});

export const BASE_MOTION_MS = Object.freeze({
  page: 240,
  press: 120,
  glyphSelect: 180,
  techConfirm: 320,
  push: 320,
  settle: 320,
  badgeFade: 1200,
});

export const TOUCH_TOKENS = Object.freeze({
  min: 88,
  iconVisual: 48,
  iconGap: 40,
  capsuleAvoid: 200,
  edgeGestureInset: 48,
});

export const BASE_TIMINGS = Object.freeze({
  debounce: 200,
  toastDefault: 1500,
});

export const BASE_LAYOUT = Object.freeze({
  pagePadding: 16,
  titleBarHeight: 88,
  titleBarHeightMain: 104,
  modalButtonHeight: 88,
  listRowHeight: 108,
  glyphCardSize: 106,
});

function scaleSize(value: number, enabled: boolean): number {
  return enabled ? Math.round(value * LARGE_TEXT_SCALE) : value;
}

export function createTheme(preferences: UiPreferences = {}): UiTheme {
  const resolved: ResolvedPreferences = Object.freeze({
    largeText: preferences.largeText === true,
    highContrast: preferences.highContrast === true,
    reducedMotion: preferences.reducedMotion === true,
  });
  const colors: Record<string, string> = {
    ...COLOR_TOKENS,
    ...(resolved.highContrast ? HIGH_CONTRAST_OVERRIDES : {}),
  };
  const typography: TypographyTokens = Object.freeze({
    h1: scaleSize(BASE_TYPOGRAPHY.h1, resolved.largeText),
    h2: scaleSize(BASE_TYPOGRAPHY.h2, resolved.largeText),
    h3: scaleSize(BASE_TYPOGRAPHY.h3, resolved.largeText),
    body: scaleSize(BASE_TYPOGRAPHY.body, resolved.largeText),
    caption: scaleSize(BASE_TYPOGRAPHY.caption, resolved.largeText),
    micro: scaleSize(BASE_TYPOGRAPHY.micro, resolved.largeText),
    glyphTroop: scaleSize(BASE_TYPOGRAPHY.glyphTroop, resolved.largeText),
    glyphGeneral: scaleSize(BASE_TYPOGRAPHY.glyphGeneral, resolved.largeText),
    glyphSmall: scaleSize(BASE_TYPOGRAPHY.glyphSmall, resolved.largeText),
  });
  const reduced = resolved.reducedMotion;
  const motion: MotionTokens = Object.freeze({
    page: reduced ? 0 : BASE_MOTION_MS.page,
    press: reduced ? 0 : BASE_MOTION_MS.press,
    glyphSelect: reduced ? 0 : BASE_MOTION_MS.glyphSelect,
    techConfirm: reduced ? 0 : BASE_MOTION_MS.techConfirm,
    push: reduced ? 0 : BASE_MOTION_MS.push,
    settle: reduced ? 0 : BASE_MOTION_MS.settle,
    badgeFade: reduced ? 0 : BASE_MOTION_MS.badgeFade,
    pulse: !reduced,
    pressedScale: reduced ? 1 : 0.97,
  });
  const stroke: StrokeTokens = Object.freeze({
    l1: resolved.highContrast ? 2 : 1,
    l2: resolved.highContrast ? 3 : 2,
    selected: 3,
  });
  return Object.freeze({
    preferences: resolved,
    colors: Object.freeze(colors),
    typography,
    lineHeight: resolved.largeText
      ? Math.round(BASE_LINE_HEIGHT * LARGE_LINE_HEIGHT_SCALE * 100) / 100
      : BASE_LINE_HEIGHT,
    spacing: SPACING_SCALE,
    radius: RADIUS_TOKENS,
    stroke,
    motion,
    touch: TOUCH_TOKENS,
    layout: BASE_LAYOUT,
    timings: BASE_TIMINGS,
  });
}

export function token(theme: UiTheme, name: string): string {
  const value = theme.colors[name];
  if (value === undefined) {
    throw new Error(`unknown color token: ${name}`);
  }
  return value;
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const normalized = hex.trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(normalized)) {
    throw new Error(`invalid hex color: ${hex}`);
  }
  return {
    r: Number.parseInt(normalized.slice(0, 2), 16),
    g: Number.parseInt(normalized.slice(2, 4), 16),
    b: Number.parseInt(normalized.slice(4, 6), 16),
  };
}

function channelLuminance(channel: number): number {
  const value = channel / 255;
  return value <= 0.03928
    ? value / 12.92
    : ((value + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  return (
    0.2126 * channelLuminance(r) +
    0.7152 * channelLuminance(g) +
    0.0722 * channelLuminance(b)
  );
}

export function contrastRatio(
  foreground: string,
  background: string,
): number {
  const first = relativeLuminance(foreground);
  const second = relativeLuminance(background);
  const lighter = Math.max(first, second);
  const darker = Math.min(first, second);
  return Math.round(((lighter + 0.05) / (darker + 0.05)) * 100) / 100;
}

export function decorativeGoldRetired(theme: UiTheme): boolean {
  return token(theme, "decor/gold") !== "#9C7A1F";
}
