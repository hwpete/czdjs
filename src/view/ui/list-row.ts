import type { PlatformCanvas2DContext } from "../../platform/types.ts";
import {
  drawText,
  fillCircle,
  fillRoundedRect,
  strokeRoundedRect,
} from "./draw.ts";
import type { Rect } from "./nine-slice.ts";
import { getActivePressPoint } from "./press-feedback.ts";
import { token } from "./tokens.ts";
import type { UiTheme } from "./tokens.ts";

export type ListRowLeading = "avatar" | "fragment" | "none";

export interface ListRowSpec {
  readonly title: string;
  readonly subtitle?: string;
  readonly leading?: ListRowLeading;
  readonly leadingText?: string;
  readonly trailingText?: string;
  readonly selected?: boolean;
  readonly disabled?: boolean;
  readonly separator?: boolean;
}

export interface ListRowStyle {
  readonly background: string;
  readonly selectedBar: string | null;
  readonly selectedBarWidth: number;
  readonly separatorColor: string;
  readonly separatorHeight: number;
  readonly titleColor: string;
  readonly subtitleColor: string;
  readonly trailingColor: string;
  readonly leadingFill: string;
  readonly leadingBorder: string | null;
  readonly outlined: boolean;
}

export interface ListRowLayout {
  readonly rect: Rect;
  readonly backgroundRect: Rect;
  readonly selectedBarRect: Rect | null;
  readonly separatorRect: Rect | null;
  readonly leadingRect: Rect | null;
  readonly titleRect: Rect;
  readonly subtitleRect: Rect | null;
  readonly trailingRect: Rect | null;
  readonly style: ListRowStyle;
}

export function resolveListRowStyle(
  theme: UiTheme,
  spec: ListRowSpec,
): ListRowStyle {
  const selected = spec.selected === true;
  const disabled = spec.disabled === true;
  return Object.freeze({
    background: selected
      ? token(theme, "accent-soft")
      : token(theme, "bg/raised"),
    selectedBar: selected ? token(theme, "action/primary") : null,
    selectedBarWidth: 6,
    separatorColor: token(theme, "line/list"),
    separatorHeight: 1,
    titleColor: disabled
      ? token(theme, "text/disabled")
      : token(theme, "text/primary"),
    subtitleColor: disabled
      ? token(theme, "text/disabled")
      : token(theme, "text/secondary"),
    trailingColor: disabled
      ? token(theme, "text/disabled")
      : token(theme, "text/secondary"),
    leadingFill: token(theme, "bg/raised2"),
    leadingBorder: disabled
      ? token(theme, "line/soft")
      : token(theme, "line/strong"),
    outlined: false,
  });
}

export function computeListRowLayout(
  theme: UiTheme,
  rect: Rect,
  spec: ListRowSpec,
): ListRowLayout {
  const style = resolveListRowStyle(theme, spec);
  const leadingKind = spec.leading ?? "none";
  const padding = 16;
  let leadingRect: Rect | null = null;
  let titleLeft = rect.x + padding;
  if (leadingKind === "avatar") {
    const size = 84;
    leadingRect = Object.freeze({
      x: rect.x + padding,
      y: rect.y + (rect.height - size) / 2,
      width: size,
      height: size,
    });
    titleLeft = leadingRect.x + size + 16;
  } else if (leadingKind === "fragment") {
    const size = 64;
    leadingRect = Object.freeze({
      x: rect.x + padding,
      y: rect.y + (rect.height - size) / 2,
      width: size,
      height: size,
    });
    titleLeft = leadingRect.x + size + 16;
  }
  const trailingWidth = spec.trailingText ? 150 : 0;
  const titleWidth = Math.max(
    0,
    rect.x + rect.width - padding - trailingWidth - (trailingWidth ? 12 : 0) - titleLeft,
  );
  const hasSubtitle = Boolean(spec.subtitle);
  const titleY = rect.y + rect.height * (hasSubtitle ? 0.36 : 0.5);
  const titleRect: Rect = Object.freeze({
    x: titleLeft,
    y: titleY - 22,
    width: titleWidth,
    height: 44,
  });
  const subtitleRect: Rect | null = hasSubtitle
    ? Object.freeze({
        x: titleLeft,
        y: rect.y + rect.height * 0.58,
        width: titleWidth,
        height: 40,
      })
    : null;
  const trailingRect: Rect | null = spec.trailingText
    ? Object.freeze({
        x: rect.x + rect.width - padding - trailingWidth,
        y: rect.y + rect.height / 2 - 22,
        width: trailingWidth,
        height: 44,
      })
    : null;
  const separatorRect =
    spec.separator === false
      ? null
      : Object.freeze({
          x: rect.x,
          y: rect.y + rect.height - style.separatorHeight,
          width: rect.width,
          height: style.separatorHeight,
        });
  const selectedBarRect = style.selectedBar
    ? Object.freeze({
        x: rect.x,
        y: rect.y,
        width: style.selectedBarWidth,
        height: rect.height,
      })
    : null;
  return Object.freeze({
    rect,
    backgroundRect: rect,
    selectedBarRect,
    separatorRect,
    leadingRect,
    titleRect,
    subtitleRect,
    trailingRect,
    style,
  });
}

export function drawListRow(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  rect: Rect,
  spec: ListRowSpec,
): ListRowLayout {
  const layout = computeListRowLayout(theme, rect, spec);
  const style = layout.style;
  context.save();
  context.fillStyle = style.background;
  context.fillRect(
    layout.backgroundRect.x,
    layout.backgroundRect.y,
    layout.backgroundRect.width,
    layout.backgroundRect.height,
  );
  context.restore();

  const press = getActivePressPoint();
  if (
    press &&
    spec.disabled !== true &&
    press.x >= rect.x &&
    press.x <= rect.x + rect.width &&
    press.y >= rect.y &&
    press.y <= rect.y + rect.height
  ) {
    context.save();
    context.globalAlpha = context.globalAlpha * 0.12;
    context.fillStyle = token(theme, "action/primary");
    context.fillRect(rect.x, rect.y, rect.width, rect.height);
    context.restore();
  }

  if (layout.selectedBarRect && style.selectedBar) {
    context.save();
    context.fillStyle = style.selectedBar;
    context.fillRect(
      layout.selectedBarRect.x,
      layout.selectedBarRect.y,
      layout.selectedBarRect.width,
      layout.selectedBarRect.height,
    );
    context.restore();
  }

  if (layout.leadingRect) {
    const leading = layout.leadingRect;
    const kind = spec.leading ?? "none";
    if (kind === "avatar") {
      fillCircle(
        context,
        leading.x + leading.width / 2,
        leading.y + leading.height / 2,
        leading.width / 2,
        style.leadingFill,
      );
      if (style.leadingBorder) {
        context.save();
        context.strokeStyle = style.leadingBorder;
        context.lineWidth = theme.stroke.l2;
        context.beginPath();
        context.arc(
          leading.x + leading.width / 2,
          leading.y + leading.height / 2,
          leading.width / 2 - theme.stroke.l2 / 2,
          0,
          Math.PI * 2,
        );
        context.stroke();
        context.restore();
      }
    } else {
      fillRoundedRect(
        context,
        leading.x,
        leading.y,
        leading.width,
        leading.height,
        theme.radius.panel,
        style.leadingFill,
      );
      if (style.leadingBorder) {
        strokeRoundedRect(
          context,
          leading.x,
          leading.y,
          leading.width,
          leading.height,
          theme.radius.panel,
          style.leadingBorder,
          theme.stroke.l2,
        );
      }
    }
    if (spec.leadingText) {
      drawText(
        context,
        spec.leadingText,
        leading.x + leading.width / 2,
        leading.y + leading.height / 2,
        {
          size: theme.typography.h3,
          color: style.titleColor,
          weight: "bold",
          align: "center",
          baseline: "middle",
          family: "serif",
        },
      );
    }
  }

  drawText(
    context,
    spec.title,
    layout.titleRect.x,
    layout.titleRect.y + layout.titleRect.height / 2,
    {
      size: theme.typography.body,
      color: style.titleColor,
      weight: "bold",
      align: "left",
      baseline: "middle",
    },
  );
  if (spec.subtitle && layout.subtitleRect) {
    drawText(
      context,
      spec.subtitle,
      layout.subtitleRect.x,
      layout.subtitleRect.y + layout.subtitleRect.height / 2,
      {
        size: theme.typography.caption,
        color: style.subtitleColor,
        align: "left",
        baseline: "middle",
      },
    );
  }
  if (spec.trailingText && layout.trailingRect) {
    drawText(
      context,
      spec.trailingText,
      layout.trailingRect.x + layout.trailingRect.width,
      layout.trailingRect.y + layout.trailingRect.height / 2,
      {
        size: theme.typography.caption,
        color: style.trailingColor,
        align: "right",
        baseline: "middle",
      },
    );
  }

  if (layout.separatorRect) {
    context.save();
    context.fillStyle = style.separatorColor;
    context.fillRect(
      layout.separatorRect.x,
      layout.separatorRect.y,
      layout.separatorRect.width,
      layout.separatorRect.height,
    );
    context.restore();
  }
  return layout;
}

export function hitTestListRow(rect: Rect, x: number, y: number): boolean {
  return (
    x >= rect.x &&
    x <= rect.x + rect.width &&
    y >= rect.y &&
    y <= rect.y + rect.height
  );
}
