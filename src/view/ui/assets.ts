import type { ResourceLoader } from "../../assets/loader.ts";
import type { LoadedImage, UiSpriteFrame } from "../../assets/types.ts";
import type { PlatformCanvas2DContext } from "../../platform/types.ts";
import { computeNineSlice } from "./nine-slice.ts";
import type { Insets, Rect } from "./nine-slice.ts";

export interface UiArtPreloadSummary {
  readonly requested: number;
  readonly loaded: readonly string[];
  readonly failed: readonly string[];
}

export interface UiSpriteDrawOptions {
  readonly alpha?: number;
  readonly source?: Rect;
}

export interface UiArtRenderer {
  readonly version: string;
  preload(): Promise<UiArtPreloadSummary>;
  getSprite(assetId: string, variant?: string): UiSpriteFrame | null;
  drawSprite(
    context: PlatformCanvas2DContext,
    sprite: UiSpriteFrame,
    dest: Rect,
    options?: UiSpriteDrawOptions,
  ): boolean;
}

export interface UiNineSliceDrawOptions {
  readonly alpha?: number;
  readonly slice?: readonly [number, number, number, number];
  readonly inset?: Insets;
}

export interface UiColorStop {
  readonly at: number;
  readonly color: string;
}

export interface UiFramedPanelDrawOptions {
  readonly inset?: number;
  readonly background?: string;
  readonly gradient?: readonly UiColorStop[];
}

type UiArtResources = Pick<ResourceLoader, "catalog" | "load" | "getData">;

const boundUiArt = new WeakMap<object, UiArtRenderer>();
let defaultUiArt: UiArtRenderer | null = null;

function clampAlpha(value: number | undefined): number | null {
  if (value === undefined || !Number.isFinite(value)) {
    return null;
  }
  return Math.max(0, Math.min(1, value));
}

function variantCandidates(variant: string): readonly string[] {
  if (variant.includes("@")) {
    return [variant];
  }
  return [`${variant}@2x`, `${variant}@1x`, variant];
}

export function createUiArt(resources: UiArtResources): UiArtRenderer {
  const atlasEntries = resources.catalog
    .getEntries("image")
    .filter((entry) => entry.id.startsWith("art:atlas:ui_v13_"));
  let preloadPromise: Promise<UiArtPreloadSummary> | null = null;

  const getSprite = (
    assetId: string,
    variant?: string,
  ): UiSpriteFrame | null => {
    const asset = resources.catalog.getUiAsset(assetId);
    if (!asset) {
      return null;
    }
    if (!variant) {
      return (
        asset.sprites.find((sprite) => sprite.key.endsWith("@1x")) ??
        asset.sprites[0] ??
        null
      );
    }
    for (const candidate of variantCandidates(variant)) {
      const direct = resources.catalog.getUiSprite(`${assetId}:${candidate}`);
      if (direct) {
        return direct;
      }
    }
    return null;
  };

  const drawsAtlasImage = (
    context: PlatformCanvas2DContext,
    sprite: UiSpriteFrame,
    dest: Rect,
    source: Rect,
    options?: UiSpriteDrawOptions,
  ): boolean => {
    if (typeof context.drawImage !== "function") {
      return false;
    }
    const loaded = resources.getData<LoadedImage>(sprite.atlasResourceId);
    const drawable = loaded?.source ?? loaded?.path ?? null;
    if (drawable === null) {
      return false;
    }
    if (
      dest.width <= 0 ||
      dest.height <= 0 ||
      source.width <= 0 ||
      source.height <= 0
    ) {
      return false;
    }
    const previousAlpha = context.globalAlpha;
    const alpha = clampAlpha(options?.alpha);
    try {
      context.save();
      if (alpha !== null) {
        context.globalAlpha = previousAlpha * alpha;
      }
      context.drawImage(
        drawable,
        source.x,
        source.y,
        source.width,
        source.height,
        dest.x,
        dest.y,
        dest.width,
        dest.height,
      );
      return true;
    } catch {
      return false;
    } finally {
      try {
        context.restore();
      } catch {
        // Restore is best effort when the host context threw during drawImage.
      }
    }
  };

  return {
    version: "ui-v13",
    async preload() {
      if (preloadPromise) {
        return preloadPromise;
      }
      preloadPromise = (async () => {
        const loaded: string[] = [];
        const failed: string[] = [];
        for (const entry of atlasEntries) {
          const result = await resources.load(entry.id);
          if (result.ok) {
            loaded.push(entry.id);
          } else {
            failed.push(entry.id);
          }
        }
        return Object.freeze({
          requested: atlasEntries.length,
          loaded: Object.freeze(loaded),
          failed: Object.freeze(failed),
        });
      })();
      return preloadPromise;
    },
    getSprite,
    drawSprite(context, sprite, dest, options) {
      const rect = sprite.rect;
      const source =
        options?.source ??
        Object.freeze({
          x: rect[0],
          y: rect[1],
          width: rect[2],
          height: rect[3],
        });
      return drawsAtlasImage(context, sprite, dest, source, options);
    },
  };
}

export function bindUiArtContext(
  context: PlatformCanvas2DContext,
  art: UiArtRenderer | null,
): void {
  if (art) {
    boundUiArt.set(context, art);
  } else {
    boundUiArt.delete(context);
  }
}

export function setDefaultUiArt(art: UiArtRenderer | null): void {
  defaultUiArt = art;
}

export function getUiArtForContext(
  context: PlatformCanvas2DContext,
): UiArtRenderer | null {
  return boundUiArt.get(context) ?? defaultUiArt;
}

export function drawUiSprite(
  context: PlatformCanvas2DContext,
  assetId: string,
  variant: string | undefined,
  dest: Rect,
  options?: UiSpriteDrawOptions,
): boolean {
  const art = getUiArtForContext(context);
  if (!art) {
    return false;
  }
  const sprite = art.getSprite(assetId, variant);
  if (!sprite) {
    return false;
  }
  return art.drawSprite(context, sprite, dest, options);
}

export function drawUiSpriteFit(
  context: PlatformCanvas2DContext,
  assetId: string,
  variant: string | undefined,
  bounds: Rect,
  options?: UiSpriteDrawOptions & { readonly align?: "center" | "top" },
): boolean {
  const art = getUiArtForContext(context);
  if (!art) {
    return false;
  }
  const sprite = art.getSprite(assetId, variant);
  if (!sprite) {
    return false;
  }
  const logicalWidth = sprite.logical[0];
  const logicalHeight = sprite.logical[1];
  if (logicalWidth <= 0 || logicalHeight <= 0) {
    return art.drawSprite(context, sprite, bounds, options);
  }
  const scale = Math.min(
    bounds.width / logicalWidth,
    bounds.height / logicalHeight,
  );
  const width = logicalWidth * scale;
  const height = logicalHeight * scale;
  return art.drawSprite(
    context,
    sprite,
    Object.freeze({
      x: bounds.x + (bounds.width - width) / 2,
      y:
        options?.align === "top"
          ? bounds.y
          : bounds.y + (bounds.height - height) / 2,
      width,
      height,
    }),
    options,
  );
}

export function drawUiNineSlice(
  context: PlatformCanvas2DContext,
  assetId: string,
  variant: string | undefined,
  dest: Rect,
  options?: UiNineSliceDrawOptions,
): boolean {
  const art = getUiArtForContext(context);
  if (!art) {
    return false;
  }
  const sprite = art.getSprite(assetId, variant);
  if (!sprite) {
    return false;
  }
  const slice = options?.slice ?? sprite.slice;
  const insets: Insets | null =
    options?.inset ??
    (slice
      ? Object.freeze({
          left: slice[0],
          top: slice[1],
          right: slice[2],
          bottom: slice[3],
        })
      : null);
  if (!insets) {
    return art.drawSprite(context, sprite, dest, { alpha: options?.alpha });
  }
  const cells = computeNineSlice(
    Object.freeze({
      x: sprite.rect[0],
      y: sprite.rect[1],
      width: sprite.size[0],
      height: sprite.size[1],
    }),
    dest,
    insets,
  );
  let drewAny = false;
  for (const cell of cells) {
    if (cell.dest.width <= 0 || cell.dest.height <= 0) {
      continue;
    }
    const drew = art.drawSprite(context, sprite, cell.dest, {
      alpha: options?.alpha,
      source: cell.source,
    });
    if (!drew) {
      return false;
    }
    drewAny = true;
  }
  return drewAny;
}

function parseHexColor(value: string): readonly [number, number, number] | null {
  if (!/^#[0-9a-fA-F]{6}$/.test(value.trim())) {
    return null;
  }
  const normalized = value.trim().slice(1);
  return [
    Number.parseInt(normalized.slice(0, 2), 16),
    Number.parseInt(normalized.slice(2, 4), 16),
    Number.parseInt(normalized.slice(4, 6), 16),
  ];
}

function gradientBandColors(
  stops: readonly UiColorStop[] | undefined,
  bands: number,
): readonly string[] | null {
  if (!stops || stops.length < 2 || bands <= 0) {
    return null;
  }
  const parsed: { at: number; rgb: readonly [number, number, number] }[] = [];
  for (const stop of stops) {
    const rgb = parseHexColor(stop.color);
    if (!rgb || !Number.isFinite(stop.at)) {
      return null;
    }
    parsed.push({
      at: Math.max(0, Math.min(1, stop.at)),
      rgb,
    });
  }
  parsed.sort((left, right) => left.at - right.at);
  const colors: string[] = [];
  for (let index = 0; index < bands; index += 1) {
    const t = (index + 0.5) / bands;
    let lower = parsed[0];
    let upper = parsed[parsed.length - 1];
    for (const stop of parsed) {
      if (stop.at <= t) {
        lower = stop;
      } else {
        upper = stop;
        break;
      }
    }
    const span = upper.at - lower.at;
    const mix = span <= 0 ? 0 : (t - lower.at) / span;
    const channels = [0, 1, 2].map((channel) => {
      const value = Math.round(
        lower.rgb[channel] + (upper.rgb[channel] - lower.rgb[channel]) * mix,
      );
      return Math.max(0, Math.min(255, value)).toString(16).padStart(2, "0");
    });
    colors.push(`#${channels.join("")}`);
  }
  return colors;
}

export function drawUiFramedPanel(
  context: PlatformCanvas2DContext,
  assetId: string,
  variant: string | undefined,
  dest: Rect,
  options?: UiFramedPanelDrawOptions,
): boolean {
  const art = getUiArtForContext(context);
  if (!art || dest.width <= 0 || dest.height <= 0) {
    return false;
  }
  const sprite = art.getSprite(assetId, variant);
  if (!sprite) {
    return false;
  }
  const inset = Math.max(0, options?.inset ?? 18);
  if (inset * 2 >= dest.width || inset * 2 >= dest.height) {
    return false;
  }
  if (!art.drawSprite(context, sprite, dest)) {
    return false;
  }
  const innerX = dest.x + inset;
  const innerY = dest.y + inset;
  const innerWidth = dest.width - inset * 2;
  const innerHeight = dest.height - inset * 2;
  const bands = 24;
  const gradient = gradientBandColors(options?.gradient, bands);
  try {
    context.save();
    if (gradient) {
      const bandHeight = innerHeight / bands;
      for (let index = 0; index < bands; index += 1) {
        context.fillStyle = gradient[index];
        const y = innerY + index * bandHeight;
        const nextY = index === bands - 1 ? innerY + innerHeight : y + bandHeight;
        context.fillRect(innerX, y, innerWidth, nextY - y);
      }
    } else {
      context.fillStyle = options?.background ?? "#2E2B52";
      context.fillRect(innerX, innerY, innerWidth, innerHeight);
    }
  } catch {
    return false;
  } finally {
    try {
      context.restore();
    } catch {
      // Restore is best effort when the host context failed while drawing.
    }
  }
  return true;
}

export function drawUiIcon(
  context: PlatformCanvas2DContext,
  assetId: string,
  iconName: string,
  centerX: number,
  centerY: number,
  size: number,
  alpha?: number,
): boolean {
  const art = getUiArtForContext(context);
  if (!art) {
    return false;
  }
  const candidates = iconName.includes("@")
    ? [iconName]
    : [`${iconName}@2x`, `${iconName}@1x`, iconName];
  for (const candidate of candidates) {
    const sprite = art.getSprite(assetId, candidate);
    if (!sprite) {
      continue;
    }
    const logicalWidth = sprite.logical[0];
    const logicalHeight = sprite.logical[1];
    const scale = size / Math.max(logicalWidth, logicalHeight, 1);
    const width = logicalWidth * scale;
    const height = logicalHeight * scale;
    const drew = art.drawSprite(
      context,
      sprite,
      Object.freeze({
        x: centerX - width / 2,
        y: centerY - height / 2,
        width,
        height,
      }),
      alpha === undefined ? undefined : { alpha },
    );
    if (drew) {
      return true;
    }
  }
  return false;
}

const BUSINESS_GLYPHS: Readonly<Record<string, string>> = Object.freeze({
  刀: "g01_dao",
  枪: "g02_qiang",
  弓: "g03_gong",
  骑: "g04_qi",
  关: "g05_guan",
  羽: "g06_yu",
  张: "g07_zhang",
  飞: "g08_fei",
  诸: "g09_zhu",
  葛: "g10_ge",
  亮: "g11_liang",
  农: "g12_nong",
});

export function businessGlyphKeyFor(text: string): string | null {
  const first = Array.from(text.trim())[0];
  return first ? BUSINESS_GLYPHS[first] ?? null : null;
}

export function drawUiBusinessGlyph(
  context: PlatformCanvas2DContext,
  text: string,
  centerX: number,
  centerY: number,
  size: number,
  ink = false,
): boolean {
  const key = businessGlyphKeyFor(text);
  if (!key) {
    return false;
  }
  return drawUiIcon(
    context,
    "glyph_business_12",
    ink ? `${key}_ink` : key,
    centerX,
    centerY,
    size,
  );
}

export function drawUiProgress(
  context: PlatformCanvas2DContext,
  assetId: string,
  trackVariant: string,
  fillVariant: string,
  rect: Rect,
  ratio: number,
  sourceBarHeight: number,
  sourceBarOffsetY: number,
): boolean {
  const art = getUiArtForContext(context);
  if (!art) {
    return false;
  }
  const track = art.getSprite(assetId, trackVariant);
  const fill = art.getSprite(assetId, fillVariant);
  if (!track || !fill) {
    return false;
  }
  const trackSource: Rect = Object.freeze({
    x: track.rect[0],
    y: track.rect[1] + sourceBarOffsetY,
    width: track.size[0],
    height: sourceBarHeight,
  });
  if (!art.drawSprite(context, track, rect, { source: trackSource })) {
    return false;
  }
  const clamped = Math.max(0, Math.min(1, ratio));
  if (clamped <= 0) {
    return true;
  }
  const fillSource: Rect = Object.freeze({
    x: fill.rect[0],
    y: fill.rect[1] + sourceBarOffsetY,
    width: fill.size[0] * clamped,
    height: sourceBarHeight,
  });
  return art.drawSprite(
    context,
    fill,
    Object.freeze({
      x: rect.x,
      y: rect.y,
      width: rect.width * clamped,
      height: rect.height,
    }),
    { source: fillSource },
  );
}

const TECH_ICON_KEYS: readonly (readonly [string, string])[] = Object.freeze([
  ["tech_m1", "tech_qiangnu"],
  ["tech_m2", "tech_tiebi"],
  ["tech_m3", "tech_fengshi"],
  ["tech_m4", "tech_benxi"],
  ["tech_m5", "tech_pocheng"],
  ["tech_a1", "tech_jinggeng"],
  ["tech_a2", "tech_guangtun"],
  ["tech_a3", "tech_fengcang"],
  ["tech_d1", "tech_jiagu"],
  ["tech_d2", "tech_wengcheng"],
  ["tech_d3", "tech_xiubu"],
  ["tech_g1", "tech_kuojun"],
  ["tech_g3", "tech_junfei"],
]);

export function techIconKeyFor(value: string): string | null {
  const normalized = value.trim().toLowerCase();
  for (const [prefix, key] of TECH_ICON_KEYS) {
    if (normalized.startsWith(prefix) || normalized.includes(prefix)) {
      return key;
    }
  }
  return null;
}

const EQUIPMENT_ICON_KEYS: Readonly<Record<string, string>> = Object.freeze({
  eq_qinglongdao: "eq_qinglongdao",
  eq_zhangbashemao: "eq_zhangbashemao",
  eq_xuantiejia: "eq_xuantiejia",
  eq_baguapao: "eq_baguapao",
});

export function equipmentIconKeyFor(value: string): string | null {
  return EQUIPMENT_ICON_KEYS[value.trim().toLowerCase()] ?? null;
}
