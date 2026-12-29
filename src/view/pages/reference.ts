import type { AppShell } from "../../app/index.ts";
import type { Page, RenderContext, TouchInput } from "../../app/types.ts";
import { buildReferenceModel } from "../../core/home/index.ts";
import {
  REFERENCE_DEFAULT_TAB,
  REFERENCE_EMPTY_DESCRIPTION,
  REFERENCE_EMPTY_HEADING,
  REFERENCE_EMPTY_ICON,
  REFERENCE_RETURN_LABEL,
  REFERENCE_TABS,
  REFERENCE_TITLE,
} from "../../core/home/reference.ts";
import type {
  HomeTableRows,
  ReferenceModel,
  ReferenceTab,
  ReferenceTabDefinition,
} from "../../core/home/index.ts";
import type {
  PlatformCanvas2DContext,
  PlatformSystemInfo,
} from "../../platform/types.ts";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../canvas/viewport.ts";
import { drawButton, hitTestButton } from "../ui/button.ts";
import { drawUiNineSlice, drawUiSprite } from "../ui/assets.ts";
import type { ButtonSpec } from "../ui/button.ts";
import {
  drawText,
  estimateTextWidth,
  fillRoundedRect,
  strokeRoundedRect,
  wrapTextLines,
} from "../ui/draw.ts";
import type { Rect } from "../ui/nine-slice.ts";
import { computeSafeAreaInsets } from "../ui/safe-area.ts";
import type { LogicalCapsuleRect } from "../ui/safe-area.ts";
import type { SafeAreaInsets } from "../ui/safe-area.ts";
import {
  drawTitleBar,
  hitTestTitleBar,
  layoutTitleBar,
} from "../ui/title-bar.ts";
import type { TitleBarLayout } from "../ui/title-bar.ts";
import { createTheme, token } from "../ui/tokens.ts";
import type { UiPreferences, UiTheme } from "../ui/tokens.ts";

export const REFERENCE_PAGE_ID = "SCR-01-ref" as const;
export const REFERENCE_SCREEN_ID = "SCR-01-ref" as const;
export const REFERENCE_PAGE_TITLE = REFERENCE_TITLE;
export const REFERENCE_EMPTY_ICON_GLYPH = REFERENCE_EMPTY_ICON;
export const REFERENCE_EMPTY_HEADING_TEXT = REFERENCE_EMPTY_HEADING;
export const REFERENCE_EMPTY_DESCRIPTION_TEXT = REFERENCE_EMPTY_DESCRIPTION;
export const REFERENCE_EMPTY_RETURN_LABEL = REFERENCE_RETURN_LABEL;
export { REFERENCE_DEFAULT_TAB, REFERENCE_TABS };
export type { ReferenceTab, ReferenceTabDefinition };

const PAGE_PADDING_X = 24;
const TABS_TOP_GAP = 8;
const TABS_BOTTOM_GAP = 12;
const TAB_HEIGHT = 88;
const TAB_GAP = 12;
const TAB_FONT_SIZE = 26;
const SECTION_HEADER_HEIGHT = 68;
const ROW_PADDING_Y = 16;
const EMPTY_ICON_SIZE = 64;
const EMPTY_BUTTON_WIDTH = 375;
const EMPTY_BUTTON_HEIGHT = 96;

export type ReferenceRow =
  | {
      readonly kind: "section";
      readonly y: number;
      readonly height: number;
      readonly title: string;
      readonly meta: string | null;
      readonly tag: string | null;
    }
  | {
      readonly kind: "unit";
      readonly y: number;
      readonly height: number;
      readonly name: string;
      readonly statText: string;
      readonly tag: string;
    }
  | {
      readonly kind: "formation";
      readonly y: number;
      readonly height: number;
      readonly name: string;
      readonly meta: string;
      readonly bonusLines: readonly string[];
    }
  | {
      readonly kind: "tech";
      readonly y: number;
      readonly height: number;
      readonly name: string;
      readonly meta: string;
      readonly tierLines: readonly string[];
    };

export interface ReferenceTabLayout {
  readonly id: ReferenceTab;
  readonly label: string;
  readonly rect: Rect;
  readonly selected: boolean;
}

export interface ReferenceLayoutOptions {
  readonly safeTop?: number;
  readonly safeBottom?: number;
  readonly logicalHeight?: number;
  readonly capsule?: LogicalCapsuleRect | null;
  readonly scrollOffset?: number;
  readonly activeTab?: ReferenceTab;
}

export interface ReferenceLayout {
  readonly model: ReferenceModel;
  readonly logicalHeight: number;
  readonly titleBar: TitleBarLayout;
  readonly activeTab: ReferenceTab;
  readonly tabsRect: Rect;
  readonly tabs: readonly ReferenceTabLayout[];
  readonly contentTop: number;
  readonly contentBottom: number;
  readonly contentRect: Rect;
  readonly totalHeight: number;
  readonly maxScroll: number;
  readonly scrollOffset: number;
  readonly rows: readonly ReferenceRow[];
  readonly empty: boolean;
  readonly emptyIconRect: Rect | null;
  readonly emptyIconFontSize: number;
  readonly emptyHeadingY: number;
  readonly emptyHeadingFontSize: number;
  readonly emptyDescriptionTop: number;
  readonly emptyDescriptionFontSize: number;
  readonly emptyDescriptionLineHeight: number;
  readonly emptyDescriptionLines: readonly string[];
  readonly returnButton: Rect | null;
  readonly returnButtonLabel: string;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function isReferenceTab(value: unknown): value is ReferenceTab {
  return (
    value === "units" || value === "formations" || value === "tech"
  );
}

export function computeReferenceLayout(
  theme: UiTheme,
  model: ReferenceModel,
  options: ReferenceLayoutOptions = {},
): ReferenceLayout {
  const safeTop = Math.max(0, options.safeTop ?? 0);
  const safeBottom = Math.max(0, options.safeBottom ?? 0);
  const logicalHeight = options.logicalHeight ?? LOGICAL_HEIGHT;
  const activeTab: ReferenceTab = isReferenceTab(options.activeTab)
    ? options.activeTab
    : REFERENCE_DEFAULT_TAB;
  const titleBar = layoutTitleBar(theme, {
    width: LOGICAL_WIDTH,
    safeTop,
    capsule: options.capsule,
    hasBack: true,
    title: REFERENCE_TITLE,
  });
  const tabsTop = titleBar.totalHeight + TABS_TOP_GAP;
  const tabsWidth = LOGICAL_WIDTH - PAGE_PADDING_X * 2;
  const tabWidth =
    (tabsWidth - TAB_GAP * (REFERENCE_TABS.length - 1)) /
    REFERENCE_TABS.length;
  const tabs: ReferenceTabLayout[] = REFERENCE_TABS.map((tab, index) =>
    Object.freeze({
      id: tab.id,
      label: tab.label,
      rect: Object.freeze({
        x: PAGE_PADDING_X + index * (tabWidth + TAB_GAP),
        y: tabsTop,
        width: tabWidth,
        height: TAB_HEIGHT,
      }),
      selected: tab.id === activeTab,
    }),
  );
  const tabsRect: Rect = Object.freeze({
    x: PAGE_PADDING_X,
    y: tabsTop,
    width: tabsWidth,
    height: TAB_HEIGHT,
  });
  const contentTop = tabsTop + TAB_HEIGHT + TABS_BOTTOM_GAP;
  const contentBottom = logicalHeight - safeBottom - 8;
  const contentHeight = Math.max(0, contentBottom - contentTop);
  const contentRect: Rect = Object.freeze({
    x: 0,
    y: contentTop,
    width: LOGICAL_WIDTH,
    height: contentHeight,
  });
  const contentWidth = LOGICAL_WIDTH - PAGE_PADDING_X * 2;
  const captionSize = theme.typography.caption;
  const bodySize = theme.typography.body;
  const captionLineHeight = Math.round(captionSize * theme.lineHeight);

  const hasTabData =
    (activeTab === "units" && model.units.length > 0) ||
    (activeTab === "formations" && model.formations.length > 0) ||
    (activeTab === "tech" && model.techFamilies.length > 0);

  if (!hasTabData) {
    const descriptionLines = wrapTextLines(
      REFERENCE_EMPTY_DESCRIPTION,
      captionSize,
      LOGICAL_WIDTH - 120,
      3,
    );
    const descriptionHeight = descriptionLines.length * captionLineHeight;
    const headingSize = theme.typography.h2;
    const total =
      EMPTY_ICON_SIZE +
      20 +
      headingSize +
      20 +
      descriptionHeight +
      36 +
      EMPTY_BUTTON_HEIGHT;
    const startY =
      contentTop + Math.max(16, Math.round((contentHeight - total) / 2));
    const iconRect: Rect = Object.freeze({
      x: (LOGICAL_WIDTH - EMPTY_ICON_SIZE) / 2,
      y: startY,
      width: EMPTY_ICON_SIZE,
      height: EMPTY_ICON_SIZE,
    });
    const headingY = startY + EMPTY_ICON_SIZE + 20;
    const descriptionTop = headingY + headingSize + 20;
    const returnButton: Rect = Object.freeze({
      x: (LOGICAL_WIDTH - EMPTY_BUTTON_WIDTH) / 2,
      y: descriptionTop + descriptionHeight + 36,
      width: EMPTY_BUTTON_WIDTH,
      height: EMPTY_BUTTON_HEIGHT,
    });
    return Object.freeze({
      model,
      logicalHeight,
      titleBar,
      activeTab,
      tabsRect,
      tabs: Object.freeze(tabs),
      contentTop,
      contentBottom,
      contentRect,
      totalHeight: 0,
      maxScroll: 0,
      scrollOffset: 0,
      rows: Object.freeze([]),
      empty: true,
      emptyIconRect: iconRect,
      emptyIconFontSize: EMPTY_ICON_SIZE,
      emptyHeadingY: headingY,
      emptyHeadingFontSize: headingSize,
      emptyDescriptionTop: descriptionTop,
      emptyDescriptionFontSize: captionSize,
      emptyDescriptionLineHeight: captionLineHeight,
      emptyDescriptionLines: Object.freeze(descriptionLines),
      returnButton,
      returnButtonLabel: REFERENCE_RETURN_LABEL,
    });
  }

  const rows: ReferenceRow[] = [];
  let cursor = 12;

  const pushSection = (
    title: string,
    meta: string | null,
    tag: string | null,
  ): void => {
    rows.push(
      Object.freeze({
        kind: "section" as const,
        y: cursor,
        height: SECTION_HEADER_HEIGHT,
        title,
        meta,
        tag,
      }),
    );
    cursor += SECTION_HEADER_HEIGHT;
  };

  if (activeTab === "units") {
    pushSection("兵种", `${model.units.length} 项`, null);
    for (const unit of model.units) {
      const statLines = wrapTextLines(
        unit.statText,
        captionSize,
        contentWidth,
        2,
      );
      const height =
        ROW_PADDING_Y +
        bodySize +
        8 +
        statLines.length * captionLineHeight +
        ROW_PADDING_Y;
      rows.push(
        Object.freeze({
          kind: "unit" as const,
          y: cursor,
          height,
          name: unit.name,
          statText: statLines.join("\n"),
          tag: unit.roleText || unit.tag,
        }),
      );
      cursor += height;
    }
  } else if (activeTab === "formations") {
    pushSection("阵法", `${model.formations.length} 阵`, null);
    for (const formation of model.formations) {
      const sourceLines = [formation.bonusText, ...formation.slotLines];
      const wrapped: string[] = [];
      for (const line of sourceLines) {
        const pieces = wrapTextLines(line, captionSize, contentWidth, 2);
        for (const piece of pieces) {
          wrapped.push(piece);
        }
      }
      const height =
        ROW_PADDING_Y +
        bodySize +
        8 +
        wrapped.length * captionLineHeight +
        ROW_PADDING_Y;
      rows.push(
        Object.freeze({
          kind: "formation" as const,
          y: cursor,
          height,
          name: formation.name,
          meta: `${formation.generalName} · ${formation.sizeText}`,
          bonusLines: Object.freeze(wrapped),
        }),
      );
      cursor += height;
    }
  } else {
    pushSection("科技", `${model.techFamilies.length} 族`, null);
    for (const family of model.techFamilies) {
      const tierLines = family.tiers.map(
        (tier) =>
          `${tier.name} ${tier.tierText} ${tier.effectText} · ${tier.targetText}`,
      );
      const wrapped: string[] = [];
      for (const line of tierLines) {
        const pieces = wrapTextLines(line, captionSize, contentWidth, 2);
        for (const piece of pieces) {
          wrapped.push(piece);
        }
      }
      const height =
        ROW_PADDING_Y +
        bodySize +
        8 +
        wrapped.length * captionLineHeight +
        ROW_PADDING_Y;
      rows.push(
        Object.freeze({
          kind: "tech" as const,
          y: cursor,
          height,
          name: family.name,
          meta: family.directionText,
          tierLines: Object.freeze(wrapped),
        }),
      );
      cursor += height;
    }
  }

  const totalHeight = cursor + 24;
  const maxScroll = Math.max(0, totalHeight - contentHeight);
  const requested = options.scrollOffset ?? 0;
  const scrollOffset = clamp(
    Number.isFinite(requested) ? requested : 0,
    0,
    maxScroll,
  );

  return Object.freeze({
    model,
    logicalHeight,
    titleBar,
    activeTab,
    tabsRect,
    tabs: Object.freeze(tabs),
    contentTop,
    contentBottom,
    contentRect,
    totalHeight,
    maxScroll,
    scrollOffset,
    rows: Object.freeze(rows),
    empty: false,
    emptyIconRect: null,
    emptyIconFontSize: EMPTY_ICON_SIZE,
    emptyHeadingY: 0,
    emptyHeadingFontSize: theme.typography.h2,
    emptyDescriptionTop: 0,
    emptyDescriptionFontSize: captionSize,
    emptyDescriptionLineHeight: captionLineHeight,
    emptyDescriptionLines: Object.freeze([]),
    returnButton: null,
    returnButtonLabel: REFERENCE_RETURN_LABEL,
  });
}

function rowScreenY(layout: ReferenceLayout, row: ReferenceRow): number {
  return layout.contentTop + row.y - layout.scrollOffset;
}

export function drawReference(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: ReferenceLayout,
): void {
  context.save();
  context.fillStyle = token(theme, "bg/base");
  context.fillRect(0, 0, LOGICAL_WIDTH, layout.logicalHeight);
  context.restore();

  drawTitleBar(context, theme, {
    width: LOGICAL_WIDTH,
    safeTop: layout.titleBar.safeTop,
    hasBack: true,
    title: REFERENCE_TITLE,
  });

  for (const tab of layout.tabs) {
    const tabSkinned = drawUiNineSlice(
      context,
      "chip_tab_badge",
      tab.selected ? "tab_selected" : "tab_default",
      tab.rect,
      { slice: [16, 12, 16, 12] },
    );
    if (!tabSkinned) {
      fillRoundedRect(
        context,
        tab.rect.x,
        tab.rect.y,
        tab.rect.width,
        tab.rect.height,
        theme.radius.panel,
        tab.selected
          ? token(theme, "accent-soft")
          : token(theme, "bg/raised"),
      );
      strokeRoundedRect(
        context,
        tab.rect.x,
        tab.rect.y,
        tab.rect.width,
        tab.rect.height,
        theme.radius.panel,
        tab.selected
          ? token(theme, "action/primary")
          : token(theme, "line/strong"),
        tab.selected ? theme.stroke.selected : theme.stroke.l1,
      );
    }
    drawText(
      context,
      tab.label,
      tab.rect.x + tab.rect.width / 2,
      tab.rect.y + tab.rect.height / 2,
      {
        size: TAB_FONT_SIZE,
        color: tabSkinned
          ? tab.selected
            ? "#F5CC53"
            : "#F1ECFA"
          : token(theme, "text/primary"),
        weight: tab.selected ? "bold" : "normal",
        align: "center",
        baseline: "middle",
      },
    );
  }

  const captionSize = theme.typography.caption;
  const bodySize = theme.typography.body;
  const captionLineHeight = layout.emptyDescriptionLineHeight;

  if (layout.empty) {
    if (layout.emptyIconRect) {
      if (
        !drawUiSprite(
          context,
          "empty_state_icons",
          "empty_dex@2x",
          layout.emptyIconRect,
        )
      ) {
        drawText(
          context,
          REFERENCE_EMPTY_ICON,
          LOGICAL_WIDTH / 2,
          layout.emptyIconRect.y + layout.emptyIconRect.height / 2,
          {
            size: layout.emptyIconFontSize,
            color: token(theme, "text/disabled"),
            align: "center",
            baseline: "middle",
            family: "serif",
          },
        );
      }
    }
    drawText(
      context,
      REFERENCE_EMPTY_HEADING,
      LOGICAL_WIDTH / 2,
      layout.emptyHeadingY,
      {
        size: layout.emptyHeadingFontSize,
        color: token(theme, "text/primary"),
        weight: "bold",
        align: "center",
        baseline: "top",
        family: "serif",
      },
    );
    for (let index = 0; index < layout.emptyDescriptionLines.length; index += 1) {
      drawText(
        context,
        layout.emptyDescriptionLines[index],
        LOGICAL_WIDTH / 2,
        layout.emptyDescriptionTop + index * captionLineHeight,
        {
          size: layout.emptyDescriptionFontSize,
          color: token(theme, "text/secondary"),
          align: "center",
          baseline: "top",
        },
      );
    }
    if (layout.returnButton) {
      drawButton(context, theme, {
        id: "reference-return",
        rect: layout.returnButton,
        label: layout.returnButtonLabel,
        variant: "secondary",
      });
    }
    return;
  }

  const contentLeft = PAGE_PADDING_X;
  const contentRight = LOGICAL_WIDTH - PAGE_PADDING_X;
  const contentWidth = contentRight - contentLeft;
  const clipContext = context as PlatformCanvas2DContext & {
    rect?: (x: number, y: number, width: number, height: number) => void;
    clip?: () => void;
  };
  const canClip =
    typeof clipContext.rect === "function" &&
    typeof clipContext.clip === "function";
  if (canClip) {
    context.save();
    context.beginPath();
    clipContext.rect!(
      layout.contentRect.x,
      layout.contentTop,
      layout.contentRect.width,
      layout.contentRect.height,
    );
    clipContext.clip!();
  }
  for (const row of layout.rows) {
    const screenY = rowScreenY(layout, row);
    if (screenY + row.height < layout.contentTop - 2) continue;
    if (screenY > layout.contentBottom + 2) break;
    if (row.kind === "section") {
      const titleY = screenY + row.height / 2;
      drawText(context, row.title, contentLeft, titleY, {
        size: theme.typography.h3,
        color: token(theme, "text/primary"),
        weight: "bold",
        align: "left",
        baseline: "middle",
        family: "serif",
      });
      const rightParts: string[] = [];
      if (row.meta) rightParts.push(row.meta);
      if (row.tag) rightParts.push(row.tag);
      if (rightParts.length > 0) {
        drawText(
          context,
          rightParts.join(" · "),
          contentRight,
          titleY,
          {
            size: captionSize,
            color: token(theme, "text/secondary"),
            align: "right",
            baseline: "middle",
          },
        );
      }
      context.save();
      context.fillStyle = token(theme, "line/list");
      context.fillRect(contentLeft, screenY + row.height - 1, contentWidth, 1);
      context.restore();
      continue;
    }
    if (row.kind === "unit") {
      drawText(context, row.name, contentLeft, screenY + ROW_PADDING_Y, {
        size: bodySize,
        color: token(theme, "text/primary"),
        weight: "bold",
        align: "left",
        baseline: "top",
      });
      const tagWidth = Math.ceil(estimateTextWidth(row.tag, captionSize) + 20);
      const tagHeight = captionSize + 8;
      const tagX = contentRight - tagWidth;
      const tagY = screenY + ROW_PADDING_Y;
      fillRoundedRect(
        context,
        tagX,
        tagY,
        tagWidth,
        tagHeight,
        tagHeight / 2,
        token(theme, "bg/raised"),
      );
      strokeRoundedRect(
        context,
        tagX,
        tagY,
        tagWidth,
        tagHeight,
        tagHeight / 2,
        token(theme, "line/soft"),
        theme.stroke.l1,
      );
      drawText(
        context,
        row.tag,
        tagX + tagWidth / 2,
        tagY + tagHeight / 2,
        {
          size: captionSize,
          color: token(theme, "text/secondary"),
          align: "center",
          baseline: "middle",
        },
      );
      const statLines = row.statText.split("\n");
      for (let index = 0; index < statLines.length; index += 1) {
        drawText(
          context,
          statLines[index],
          contentLeft,
          screenY + ROW_PADDING_Y + bodySize + 8 + index * captionLineHeight,
          {
            size: captionSize,
            color: token(theme, "text/secondary"),
            align: "left",
            baseline: "top",
          },
        );
      }
      context.save();
      context.fillStyle = token(theme, "line/list");
      context.fillRect(contentLeft, screenY + row.height - 1, contentWidth, 1);
      context.restore();
      continue;
    }
    if (row.kind === "formation") {
      drawText(context, row.name, contentLeft, screenY + ROW_PADDING_Y, {
        size: bodySize,
        color: token(theme, "text/primary"),
        weight: "bold",
        align: "left",
        baseline: "top",
      });
      drawText(context, row.meta, contentRight, screenY + ROW_PADDING_Y + 4, {
        size: captionSize,
        color: token(theme, "text/secondary"),
        align: "right",
        baseline: "top",
      });
      const bonusTop = screenY + ROW_PADDING_Y + bodySize + 8;
      for (let index = 0; index < row.bonusLines.length; index += 1) {
        drawText(
          context,
          row.bonusLines[index],
          contentLeft,
          bonusTop + index * captionLineHeight,
          {
            size: captionSize,
            color: token(theme, "text/secondary"),
            align: "left",
            baseline: "top",
          },
        );
      }
      context.save();
      context.fillStyle = token(theme, "line/list");
      context.fillRect(contentLeft, screenY + row.height - 1, contentWidth, 1);
      context.restore();
      continue;
    }
    drawText(context, row.name, contentLeft, screenY + ROW_PADDING_Y, {
      size: bodySize,
      color: token(theme, "text/primary"),
      weight: "bold",
      align: "left",
      baseline: "top",
    });
    drawText(context, row.meta, contentRight, screenY + ROW_PADDING_Y + 4, {
      size: captionSize,
      color: token(theme, "text/secondary"),
      align: "right",
      baseline: "top",
    });
    const tierTop = screenY + ROW_PADDING_Y + bodySize + 8;
    for (let index = 0; index < row.tierLines.length; index += 1) {
      drawText(
        context,
        row.tierLines[index],
        contentLeft,
        tierTop + index * captionLineHeight,
        {
          size: captionSize,
          color: token(theme, "text/secondary"),
          align: "left",
          baseline: "top",
        },
      );
    }
    context.save();
    context.fillStyle = token(theme, "line/list");
    context.fillRect(contentLeft, screenY + row.height - 1, contentWidth, 1);
    context.restore();
  }
  if (canClip) {
    context.restore();
  }

  if (layout.maxScroll > 0) {
    const trackX = LOGICAL_WIDTH - 10;
    const trackHeight = layout.contentBottom - layout.contentTop;
    const thumbHeight = Math.max(
      48,
      Math.round(
        (trackHeight * (trackHeight / (layout.totalHeight + 16))) * 1,
      ),
    );
    const thumbTravel = Math.max(0, trackHeight - thumbHeight);
    const thumbY =
      layout.contentTop +
      (layout.maxScroll > 0
        ? Math.round((layout.scrollOffset / layout.maxScroll) * thumbTravel)
        : 0);
    fillRoundedRect(
      context,
      trackX,
      layout.contentTop,
      4,
      trackHeight,
      2,
      token(theme, "bg/raised2"),
    );
    fillRoundedRect(
      context,
      trackX,
      thumbY,
      4,
      thumbHeight,
      2,
      token(theme, "line/strong"),
    );
  }
}

export type ReferenceHitTarget =
  | "back"
  | "return"
  | `tab:${ReferenceTab}`;

export function hitTestReference(
  layout: ReferenceLayout,
  x: number,
  y: number,
): ReferenceHitTarget | null {
  const titleHit = hitTestTitleBar(layout.titleBar, x, y);
  if (titleHit?.kind === "back") {
    return "back";
  }
  for (const tab of layout.tabs) {
    if (
      x >= tab.rect.x &&
      x <= tab.rect.x + tab.rect.width &&
      y >= tab.rect.y &&
      y <= tab.rect.y + tab.rect.height
    ) {
      return `tab:${tab.id}`;
    }
  }
  if (layout.returnButton) {
    const spec: ButtonSpec = {
      id: "reference-return",
      rect: layout.returnButton,
      label: layout.returnButtonLabel,
      variant: "secondary",
    };
    if (hitTestButton(spec, x, y)) {
      return "return";
    }
  }
  return null;
}

export type ReferenceBackSource = "title" | "button" | "system";

export interface ReferenceBackEvent {
  readonly pageId: typeof REFERENCE_PAGE_ID;
  readonly source: ReferenceBackSource;
}

export interface ReferencePageState {
  readonly pageId: typeof REFERENCE_PAGE_ID;
  readonly screenId: typeof REFERENCE_SCREEN_ID;
  readonly title: string;
  readonly activeTab: ReferenceTab;
  readonly hasData: boolean;
  readonly empty: boolean;
  readonly counts: {
    readonly units: number;
    readonly formations: number;
    readonly techFamilies: number;
  };
  readonly scrollOffset: number;
  readonly maxScroll: number;
  readonly backCalls: number;
  readonly lastBackSource: ReferenceBackSource | null;
  readonly entered: boolean;
  readonly safeArea: SafeAreaInsets;
}

export interface ReferencePageOptions {
  readonly tables?: HomeTableRows | null;
  readonly model?: ReferenceModel;
  readonly preferences?: UiPreferences;
  readonly theme?: UiTheme;
  readonly systemInfo?: PlatformSystemInfo;
  readonly initialScrollOffset?: number;
  readonly initialTab?: ReferenceTab;
  readonly onBack?: (
    source: ReferenceBackSource,
    state: ReferencePageState,
  ) => void;
}

export interface ReferencePage extends Page {
  getState(): ReferencePageState;
  getModel(): ReferenceModel;
  getActiveTab(): ReferenceTab;
  setActiveTab(tab: ReferenceTab): ReferenceTab;
  setScrollOffset(offset: number): number;
  scrollBy(delta: number): number;
}

const DEFAULT_SAFE_AREA: SafeAreaInsets = Object.freeze({
  top: 0,
  right: 0,
  bottom: 0,
  left: 0,
  contentWidth: LOGICAL_WIDTH,
  contentHeight: LOGICAL_HEIGHT,
  logicalHeight: LOGICAL_HEIGHT,
  topStart: 88,
  bottomSafe: 32,
});

export function createReferencePage(
  options: ReferencePageOptions = {},
): ReferencePage {
  const theme = options.theme ?? createTheme(options.preferences);
  const model = options.model ?? buildReferenceModel(options.tables ?? null);
  let safeArea: SafeAreaInsets = DEFAULT_SAFE_AREA;
  let activeTab: ReferenceTab = isReferenceTab(options.initialTab)
    ? options.initialTab
    : REFERENCE_DEFAULT_TAB;
  let scrollOffset = Math.max(0, options.initialScrollOffset ?? 0);
  let entered = false;
  let backCalls = 0;
  let lastBackSource: ReferenceBackSource | null = null;
  let dragStartY: number | null = null;
  let dragStartOffset = 0;
  let dragging = false;
  let suppressTapUntil = 0;

  const layoutFor = (): ReferenceLayout =>
    computeReferenceLayout(theme, model, {
      safeTop: safeArea.topStart,
      safeBottom: safeArea.bottomSafe,
      logicalHeight: safeArea.logicalHeight,
      capsule: safeArea.capsule,
      scrollOffset,
      activeTab,
    });

  const clampOffset = (value: number, layout: ReferenceLayout): number => {
    if (!Number.isFinite(value)) return layout.scrollOffset;
    const next = clamp(value, 0, layout.maxScroll);
    scrollOffset = next;
    return next;
  };

  const triggerBack = (source: ReferenceBackSource): boolean => {
    backCalls += 1;
    lastBackSource = source;
    const state = buildState();
    options.onBack?.(source, state);
    return true;
  };

  const buildState = (): ReferencePageState => {
    const layout = layoutFor();
    return Object.freeze({
      pageId: REFERENCE_PAGE_ID,
      screenId: REFERENCE_SCREEN_ID,
      title: REFERENCE_TITLE,
      activeTab,
      hasData: model.hasData,
      empty: layout.empty,
      counts: Object.freeze({
        units: model.units.length,
        formations: model.formations.length,
        techFamilies: model.techFamilies.length,
      }),
      scrollOffset: layout.scrollOffset,
      maxScroll: layout.maxScroll,
      backCalls,
      lastBackSource,
      entered,
      safeArea,
    });
  };

  const page: ReferencePage = {
    id: REFERENCE_PAGE_ID,
    onEnter() {
      entered = true;
      const layout = layoutFor();
      clampOffset(scrollOffset, layout);
    },
    render(frame: RenderContext) {
      safeArea = computeSafeAreaInsets(options.systemInfo, frame.viewport);
      const layout = layoutFor();
      clampOffset(scrollOffset, layout);
      drawReference(frame.context, theme, layout);
    },
    onInput(input: TouchInput) {
      if (input.type === "start") {
        dragStartY = input.y;
        dragStartOffset = scrollOffset;
        dragging = false;
        return false;
      }
      if (input.type === "move") {
        if (dragStartY === null) return false;
        const delta = input.y - dragStartY;
        if (!dragging && Math.abs(delta) < 8) return false;
        dragging = true;
        const layout = layoutFor();
        clampOffset(dragStartOffset - delta, layout);
        suppressTapUntil = input.timestamp + 200;
        return true;
      }
      if (input.type === "end" || input.type === "cancel") {
        if (dragging) {
          suppressTapUntil = input.timestamp + 200;
          dragging = false;
          dragStartY = null;
          return true;
        }
        dragging = false;
        dragStartY = null;
        return false;
      }
      if (input.type !== "tap") return false;
      if (input.timestamp < suppressTapUntil) return true;
      const layout = layoutFor();
      const hit = hitTestReference(layout, input.x, input.y);
      if (!hit) return false;
      if (hit.startsWith("tab:")) {
        const tab = hit.slice(4);
        if (isReferenceTab(tab)) {
          if (activeTab !== tab) {
            activeTab = tab;
            scrollOffset = 0;
          }
          return true;
        }
        return false;
      }
      triggerBack(hit === "back" ? "title" : "button");
      return true;
    },
    handleBack() {
      return triggerBack("system");
    },
    getState() {
      return buildState();
    },
    getModel() {
      return model;
    },
    getActiveTab() {
      return activeTab;
    },
    setActiveTab(tab: ReferenceTab) {
      if (isReferenceTab(tab)) {
        activeTab = tab;
        scrollOffset = 0;
      }
      return activeTab;
    },
    setScrollOffset(offset: number) {
      const layout = layoutFor();
      return clampOffset(offset, layout);
    },
    scrollBy(delta: number) {
      const layout = layoutFor();
      return clampOffset(scrollOffset + delta, layout);
    },
  };
  return page;
}

export interface OpenReferencePageOptions
  extends Omit<ReferencePageOptions, "onBack"> {
  readonly onBack?: (
    source: ReferenceBackSource,
    state: ReferencePageState,
  ) => void;
}

export function openReferencePage(
  app: AppShell,
  options: OpenReferencePageOptions = {},
): ReferencePage {
  let page: ReferencePage;
  page = createReferencePage({
    ...options,
    onBack(source, state) {
      if (app.getState().currentPageId === REFERENCE_PAGE_ID) {
        app.popPage();
      }
      options.onBack?.(source, state);
    },
  });
  app.pushPage(page);
  return page;
}
