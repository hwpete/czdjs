import type { PlatformCanvas2DContext } from "../../platform/types.ts";
import { drawButton } from "./button.ts";
import type { ButtonSpec } from "./button.ts";
import { drawText, estimateTextWidth, fillRoundedRect, strokeRoundedRect } from "./draw.ts";
import {
  getCapsuleAwareContentRight,
  TOP_BAR_NORMAL_RIGHT_MARGIN,
} from "./safe-area.ts";
import type { LogicalCapsuleRect } from "./safe-area.ts";
import type { Rect } from "./nine-slice.ts";
import { token } from "./tokens.ts";
import type { UiTheme } from "./tokens.ts";

export interface TitleBarAction {
  readonly id: string;
  readonly label: string;
}

export interface TitleBarLayoutOptions {
  readonly width?: number;
  readonly barHeight?: number;
  readonly safeTop?: number;
  readonly hasBack?: boolean;
  readonly backLabel?: string;
  readonly title?: string;
  readonly centerTitle?: boolean;
  readonly actions?: readonly TitleBarAction[];
  readonly capsuleAvoid?: number;
  readonly capsule?: LogicalCapsuleRect | null;
  readonly pressedActionId?: string | null;
  readonly focusedActionId?: string | null;
}

export interface TitleBarActionLayout {
  readonly id: string;
  readonly label: string;
  readonly rect: Rect;
}

export interface TitleBarLayout {
  readonly width: number;
  readonly safeTop: number;
  readonly barHeight: number;
  readonly totalHeight: number;
  readonly contentTop: number;
  readonly contentBottom: number;
  readonly rightLimit: number;
  readonly capsuleRect: Rect;
  readonly backRect: Rect | null;
  readonly backLabel: string;
  readonly titleRect: Rect;
  readonly title: string;
  readonly actions: readonly TitleBarActionLayout[];
}

export const TITLE_BAR_DEFAULT_HEIGHT = 88;
export const TITLE_BAR_ACTION_SIZE = 88;
export const TITLE_BAR_ACTION_GAP = 8;

export function layoutTitleBar(
  theme: UiTheme,
  options: TitleBarLayoutOptions = {},
): TitleBarLayout {
  const width = options.width ?? 750;
  const barHeight = options.barHeight ?? theme.layout.titleBarHeight;
  const safeTop = Math.max(0, options.safeTop ?? 0);
  const contentTop = safeTop;
  const contentBottom = safeTop + barHeight;
  const rightLimit =
    options.capsuleAvoid !== undefined
      ? Math.max(0, width - options.capsuleAvoid)
      : options.capsule !== undefined
        ? getCapsuleAwareContentRight(
            options.capsule,
            contentTop,
            contentBottom,
            theme.touch.capsuleAvoid,
          )
        : Math.max(0, width - TOP_BAR_NORMAL_RIGHT_MARGIN);
  const capsuleAvoid = Math.max(0, width - rightLimit);
  const capsuleRect: Rect = Object.freeze({
    x: width - capsuleAvoid,
    y: contentTop,
    width: capsuleAvoid,
    height: barHeight,
  });
  const hasBack = options.hasBack === true;
  const backRect: Rect | null = hasBack
    ? Object.freeze({ x: 8, y: contentTop, width: 88, height: 88 })
    : null;
  const actions = options.actions ?? [];
  const actionLayouts: TitleBarActionLayout[] = [];
  const actionSize = TITLE_BAR_ACTION_SIZE;
  const gap = TITLE_BAR_ACTION_GAP;
  const totalActionsWidth =
    actions.length * actionSize + Math.max(0, actions.length - 1) * gap;
  let cursor = rightLimit - totalActionsWidth;
  for (const action of actions) {
    actionLayouts.push(
      Object.freeze({
        id: action.id,
        label: action.label,
        rect: Object.freeze({
          x: cursor,
          y: contentTop,
          width: actionSize,
          height: 88,
        }),
      }),
    );
    cursor += actionSize + gap;
  }
  const titleLeft = backRect ? backRect.x + backRect.width + 8 : 16;
  const titleRight =
    actionLayouts.length > 0
      ? actionLayouts[0].rect.x - 8
      : rightLimit - 8;
  let titleRect: Rect;
  if (options.centerTitle === true) {
    const measured =
      options.title !== undefined && options.title.length > 0
        ? estimateTextWidth(options.title, theme.typography.h3) + 24
        : 0;
    const centeredWidth = Math.min(width, Math.max(0, measured));
    titleRect = Object.freeze({
      x: (width - centeredWidth) / 2,
      y: contentTop,
      width: centeredWidth,
      height: barHeight,
    });
  } else {
    titleRect = Object.freeze({
      x: titleLeft,
      y: contentTop,
      width: Math.max(0, titleRight - titleLeft),
      height: barHeight,
    });
  }
  return Object.freeze({
    width,
    safeTop,
    barHeight,
    totalHeight: safeTop + barHeight,
    contentTop,
    contentBottom,
    rightLimit,
    capsuleRect,
    backRect,
    backLabel: options.backLabel ?? "‹",
    titleRect,
    title: options.title ?? "",
    actions: Object.freeze(actionLayouts),
  });
}

export interface TitleBarHit {
  readonly kind: "back" | "action";
  readonly id: string;
  readonly rect: Rect;
}

function inside(rect: Rect, x: number, y: number): boolean {
  return (
    x >= rect.x &&
    x <= rect.x + rect.width &&
    y >= rect.y &&
    y <= rect.y + rect.height
  );
}

export function hitTestTitleBar(
  layout: TitleBarLayout,
  x: number,
  y: number,
): TitleBarHit | null {
  if (layout.backRect && inside(layout.backRect, x, y)) {
    return Object.freeze({
      kind: "back",
      id: "back",
      rect: layout.backRect,
    });
  }
  for (const action of layout.actions) {
    if (inside(action.rect, x, y)) {
      return Object.freeze({
        kind: "action",
        id: action.id,
        rect: action.rect,
      });
    }
  }
  return null;
}

export interface DrawTitleBarOptions extends TitleBarLayoutOptions {
  readonly showCapsuleReserved?: boolean;
}

export function drawTitleBar(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  options: DrawTitleBarOptions = {},
): TitleBarLayout {
  const layout = layoutTitleBar(theme, options);
  context.save();
  context.fillStyle = token(theme, "bg/base");
  context.fillRect(0, 0, layout.width, layout.totalHeight);
  context.fillStyle = token(theme, "line/strong");
  context.fillRect(0, layout.totalHeight - 1, layout.width, 1);
  context.restore();

  if (options.showCapsuleReserved) {
    context.save();
    context.globalAlpha = 0.35;
    strokeRoundedRect(
      context,
      layout.capsuleRect.x + 8,
      layout.capsuleRect.y + 8,
      layout.capsuleRect.width - 16,
      layout.capsuleRect.height - 16,
      22,
      token(theme, "line/strong"),
      2,
    );
    context.restore();
  }

  if (layout.backRect) {
    const state =
      options.pressedActionId === "back"
        ? "pressed"
        : options.focusedActionId === "back"
          ? "focused"
          : "normal";
    const backSpec: ButtonSpec = {
      id: "back",
      rect: layout.backRect,
      label: layout.backLabel,
      variant: "icon",
      state,
    };
    drawButton(context, theme, backSpec);
  }

  if (layout.title.length > 0) {
    drawText(
      context,
      layout.title,
      layout.titleRect.x + layout.titleRect.width / 2,
      layout.titleRect.y + layout.titleRect.height / 2,
      {
        size: theme.typography.h3,
        color: token(theme, "text/primary"),
        weight: "bold",
        align: "center",
        baseline: "middle",
        family: "serif",
      },
    );
  }

  for (const action of layout.actions) {
    const state =
      options.pressedActionId === action.id
        ? "pressed"
        : options.focusedActionId === action.id
          ? "focused"
          : "normal";
    drawButton(context, theme, {
      id: action.id,
      rect: action.rect,
      label: action.label,
      variant: "icon",
      state,
    });
  }
  return layout;
}

export function fillTitleBarBackground(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: TitleBarLayout,
  color?: string,
): void {
  fillRoundedRect(
    context,
    0,
    0,
    layout.width,
    layout.totalHeight,
    0,
    color ?? token(theme, "bg/base"),
  );
}
