import type { AppShell } from "../../app/index.ts";
import type { Page, RenderContext, TouchInput } from "../../app/types.ts";
import type {
  PlatformCanvas2DContext,
  PlatformSystemInfo,
} from "../../platform/types.ts";
import type { Rect } from "../ui/nine-slice.ts";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../canvas/viewport.ts";
import { drawButton, hitTestButton } from "../ui/button.ts";
import { drawUiSprite } from "../ui/assets.ts";
import type { ButtonVariant } from "../ui/button.ts";
import {
  drawText,
  estimateTextWidth,
  fillRoundedRect,
  strokeRoundedRect,
  wrapTextLines,
} from "../ui/draw.ts";
import { computeSafeAreaInsets } from "../ui/safe-area.ts";
import type { SafeAreaInsets } from "../ui/safe-area.ts";
import { createTheme, OVERLAY_MASK_ALPHA, token } from "../ui/tokens.ts";
import type { UiPreferences, UiTheme } from "../ui/tokens.ts";

export const RECONNECT_SCREEN_ID = "SCR-12";
export const RECONNECT_PAGE_ID = "SCR-12";
export const RECONNECT_RETAINED_NOTE = "首版不可达（保留页面）";
export const RECONNECT_FIRST_VERSION_REACHABLE = false as const;

export type ReconnectFrameId = "SCR-12a" | "SCR-12b" | "SCR-12c";
export type ReconnectPresentation = "overlay" | "panel";
export type ReconnectActionId =
  | "retry"
  | "leave"
  | "continue"
  | "wait"
  | "exit";
export type ReconnectStateId =
  | "SCR12-R01"
  | "SCR12-R02"
  | "SCR12-R03"
  | "SCR12-R04"
  | "SCR12-R05";

export interface ReconnectActionDefinition {
  readonly id: ReconnectActionId;
  readonly label: string;
  readonly variant: ButtonVariant;
}

export interface ReconnectStateDefinition {
  readonly stateId: ReconnectStateId;
  readonly screenId: typeof RECONNECT_SCREEN_ID;
  readonly frameId: ReconnectFrameId;
  readonly name: string;
  readonly presentation: ReconnectPresentation;
  readonly title: string;
  readonly badge: string | null;
  readonly message: string;
  readonly footnote: string | null;
  readonly actions: readonly ReconnectActionDefinition[];
  readonly retainedNote: typeof RECONNECT_RETAINED_NOTE;
  readonly firstVersionReachable: typeof RECONNECT_FIRST_VERSION_REACHABLE;
  readonly caseId: string;
}

function action(
  id: ReconnectActionId,
  label: string,
  variant: ButtonVariant,
): ReconnectActionDefinition {
  return Object.freeze({ id, label, variant });
}

export const RECONNECT_STATE_DEFINITIONS: Readonly<
  Record<ReconnectStateId, ReconnectStateDefinition>
> = Object.freeze({
  "SCR12-R01": Object.freeze({
    stateId: "SCR12-R01",
    screenId: RECONNECT_SCREEN_ID,
    frameId: "SCR-12a",
    name: "连接中",
    presentation: "overlay",
    title: "正在重新连接…",
    badge: null,
    message: "请稍候，不会重放开局。",
    footnote: null,
    actions: Object.freeze([
      action("retry", "重试", "primary"),
      action("leave", "离开", "secondary"),
    ]),
    retainedNote: RECONNECT_RETAINED_NOTE,
    firstVersionReachable: RECONNECT_FIRST_VERSION_REACHABLE,
    caseId: "U37",
  }),
  "SCR12-R02": Object.freeze({
    stateId: "SCR12-R02",
    screenId: RECONNECT_SCREEN_ID,
    frameId: "SCR-12c",
    name: "已自动提交",
    presentation: "panel",
    title: "已恢复",
    badge: "本轮已自动提交",
    message: "已到截止时间，无法补做本轮操作",
    footnote: null,
    actions: Object.freeze([
      action("continue", "继续对局", "primary"),
      action("leave", "返回主界面", "secondary"),
    ]),
    retainedNote: RECONNECT_RETAINED_NOTE,
    firstVersionReachable: RECONNECT_FIRST_VERSION_REACHABLE,
    caseId: "U37",
  }),
  "SCR12-R03": Object.freeze({
    stateId: "SCR12-R03",
    screenId: RECONNECT_SCREEN_ID,
    frameId: "SCR-12c",
    name: "战斗中重连科技",
    presentation: "panel",
    title: "战斗中已重连",
    badge: "科技下轮生效",
    message: "科技效果从下一轮生效，不追溯本轮已造成的伤害。",
    footnote: null,
    actions: Object.freeze([action("continue", "继续", "primary")]),
    retainedNote: RECONNECT_RETAINED_NOTE,
    firstVersionReachable: RECONNECT_FIRST_VERSION_REACHABLE,
    caseId: "U37",
  }),
  "SCR12-R04": Object.freeze({
    stateId: "SCR12-R04",
    screenId: RECONNECT_SCREEN_ID,
    frameId: "SCR-12c",
    name: "公开阶段断线",
    presentation: "panel",
    title: "公开已结束",
    badge: null,
    message: "公开阶段已结束，将直接进入战斗，不重放公开过程。",
    footnote: null,
    actions: Object.freeze([action("continue", "继续", "primary")]),
    retainedNote: RECONNECT_RETAINED_NOTE,
    firstVersionReachable: RECONNECT_FIRST_VERSION_REACHABLE,
    caseId: "U37",
  }),
  "SCR12-R05": Object.freeze({
    stateId: "SCR12-R05",
    screenId: RECONNECT_SCREEN_ID,
    frameId: "SCR-12b",
    name: "锁定等待期断线",
    presentation: "panel",
    title: "回到等待态",
    badge: null,
    message: "倒计时按权威值继续，不会暂停，也不会错过公开。",
    footnote: "等待期间保持原锁定状态",
    actions: Object.freeze([
      action("wait", "等待", "primary"),
      action("exit", "退出", "secondary"),
    ]),
    retainedNote: RECONNECT_RETAINED_NOTE,
    firstVersionReachable: RECONNECT_FIRST_VERSION_REACHABLE,
    caseId: "U37",
  }),
});

export const RECONNECT_FRAME_DEFINITIONS: Readonly<
  Record<
    ReconnectFrameId,
    {
      readonly frameId: ReconnectFrameId;
      readonly screenId: typeof RECONNECT_SCREEN_ID;
      readonly stateId: ReconnectStateId;
      readonly label: string;
    }
  >
> = Object.freeze({
  "SCR-12a": Object.freeze({
    frameId: "SCR-12a",
    screenId: RECONNECT_SCREEN_ID,
    stateId: "SCR12-R01",
    label: "连接中",
  }),
  "SCR-12b": Object.freeze({
    frameId: "SCR-12b",
    screenId: RECONNECT_SCREEN_ID,
    stateId: "SCR12-R05",
    label: "连接失败/等待",
  }),
  "SCR-12c": Object.freeze({
    frameId: "SCR-12c",
    screenId: RECONNECT_SCREEN_ID,
    stateId: "SCR12-R02",
    label: "已自动提交",
  }),
});

export const RECONNECT_STATE_ORDER: readonly ReconnectStateId[] = Object.freeze([
  "SCR12-R01",
  "SCR12-R02",
  "SCR12-R03",
  "SCR12-R04",
  "SCR12-R05",
]);

export function getReconnectDefinition(
  stateOrFrame: ReconnectStateId | ReconnectFrameId,
): ReconnectStateDefinition {
  if (stateOrFrame in RECONNECT_STATE_DEFINITIONS) {
    return RECONNECT_STATE_DEFINITIONS[stateOrFrame as ReconnectStateId];
  }
  const frame = RECONNECT_FRAME_DEFINITIONS[stateOrFrame as ReconnectFrameId];
  return RECONNECT_STATE_DEFINITIONS[frame.stateId];
}

export interface ReconnectActionButton {
  readonly id: ReconnectActionId;
  readonly label: string;
  readonly variant: ButtonVariant;
  readonly rect: Rect;
}

export interface ReconnectLayoutOptions {
  readonly safeTop?: number;
  readonly safeBottom?: number;
  readonly logicalHeight?: number;
}

export interface ReconnectLayout {
  readonly definition: ReconnectStateDefinition;
  readonly safeTop: number;
  readonly safeBottom: number;
  readonly logicalHeight: number;
  readonly contentTop: number;
  readonly contentBottom: number;
  readonly topBarRect: Rect;
  readonly topBarLabel: string;
  readonly topBarLabelRect: Rect;
  readonly timerLabel: string;
  readonly timerRect: Rect;
  readonly fieldRect: Rect;
  readonly fieldLabel: string;
  readonly cardRect: Rect;
  readonly titleY: number;
  readonly titleFontSize: number;
  readonly titleLineHeight: number;
  readonly titleLines: readonly string[];
  readonly badgeRect: Rect | null;
  readonly badgeFontSize: number;
  readonly badgeLabel: string | null;
  readonly messageY: number;
  readonly messageFontSize: number;
  readonly messageLineHeight: number;
  readonly messageLines: readonly string[];
  readonly footnoteY: number | null;
  readonly footnoteFontSize: number;
  readonly footnoteLineHeight: number;
  readonly footnoteLines: readonly string[];
  readonly actions: readonly ReconnectActionButton[];
}

const CARD_MAX_WIDTH = 590;
const CARD_PADDING = 32;
const CARD_GAP = 20;
const ACTION_GAP = 16;
const ACTION_HEIGHT = 88;
const MAX_TITLE_LINES = 2;
const MAX_MESSAGE_LINES = 4;
const MAX_FOOTNOTE_LINES = 2;
const TOP_BAR_INSET = 20;
const TOP_BAR_HEIGHT = 64;
const FIELD_MARGIN = 12;
const FIELD_TOP_GAP = 12;

export function computeReconnectLayout(
  theme: UiTheme,
  stateOrFrame: ReconnectStateId | ReconnectFrameId,
  options: ReconnectLayoutOptions = {},
): ReconnectLayout {
  const definition = getReconnectDefinition(stateOrFrame);
  const safeTop = Math.max(0, options.safeTop ?? 0);
  const safeBottom = Math.max(0, options.safeBottom ?? 0);
  const logicalHeight = options.logicalHeight ?? LOGICAL_HEIGHT;
  const contentTop = safeTop;
  const contentBottom = logicalHeight - safeBottom;

  const topBarRect: Rect = Object.freeze({
    x: TOP_BAR_INSET,
    y: contentTop + TOP_BAR_INSET,
    width: LOGICAL_WIDTH - TOP_BAR_INSET * 2,
    height: TOP_BAR_HEIGHT,
  });

  const titleFontSize = theme.typography.h3;
  const titleLineHeight = Math.round(titleFontSize * theme.lineHeight);
  const badgeFontSize = theme.typography.caption;
  const badgeHeight = Math.max(44, Math.round(badgeFontSize * 1.8));
  const messageFontSize = theme.typography.body;
  const messageLineHeight = Math.round(messageFontSize * theme.lineHeight);
  const footnoteFontSize = theme.typography.caption;
  const footnoteLineHeight = Math.round(footnoteFontSize * theme.lineHeight);

  const cardWidth = Math.min(
    CARD_MAX_WIDTH,
    LOGICAL_WIDTH - theme.layout.pagePadding * 2,
  );
  const cardX = (LOGICAL_WIDTH - cardWidth) / 2;
  const innerWidth = cardWidth - CARD_PADDING * 2;

  const titleLines = wrapTextLines(
    definition.title,
    titleFontSize,
    innerWidth,
    MAX_TITLE_LINES,
  );
  const badgeLabel = definition.badge;
  const badgeWidth = badgeLabel
    ? Math.min(
        innerWidth,
        Math.ceil(estimateTextWidth(badgeLabel, badgeFontSize) + 32),
      )
    : 0;
  const messageLines = wrapTextLines(
    definition.message,
    messageFontSize,
    innerWidth,
    MAX_MESSAGE_LINES,
  );
  const footnoteLines = definition.footnote
    ? wrapTextLines(
        definition.footnote,
        footnoteFontSize,
        innerWidth,
        MAX_FOOTNOTE_LINES,
      )
    : [];

  const titleBlock = titleLines.length * titleLineHeight;
  const badgeBlock = badgeLabel ? 16 + badgeHeight : 0;
  const messageBlock = messageLines.length * messageLineHeight;
  const footnoteBlock =
    footnoteLines.length > 0
      ? 16 + footnoteLines.length * footnoteLineHeight
      : 0;
  const actionsHeight =
    definition.actions.length * ACTION_HEIGHT +
    Math.max(0, definition.actions.length - 1) * ACTION_GAP;

  const cardHeight =
    CARD_PADDING +
    titleBlock +
    badgeBlock +
    CARD_GAP +
    messageBlock +
    footnoteBlock +
    28 +
    actionsHeight +
    CARD_PADDING;

  const availableHeight = contentBottom - contentTop;
  const centeredTop =
    contentTop + Math.round((availableHeight - cardHeight) / 2);
  const cardY = Math.max(contentTop + 24, centeredTop);
  const cardRect: Rect = Object.freeze({
    x: cardX,
    y: cardY,
    width: cardWidth,
    height: cardHeight,
  });

  let cursorY = cardY + CARD_PADDING;
  const titleY = cursorY;
  cursorY += titleBlock;

  let badgeRect: Rect | null = null;
  if (badgeLabel) {
    cursorY += 16;
    badgeRect = Object.freeze({
      x: (LOGICAL_WIDTH - badgeWidth) / 2,
      y: cursorY,
      width: badgeWidth,
      height: badgeHeight,
    });
    cursorY += badgeHeight;
  }

  cursorY += CARD_GAP;
  const messageY = cursorY;
  cursorY += messageBlock;

  let footnoteY: number | null = null;
  if (footnoteLines.length > 0) {
    cursorY += 16;
    footnoteY = cursorY;
    cursorY += footnoteLines.length * footnoteLineHeight;
  }

  cursorY += 28;
  const actions: ReconnectActionButton[] = definition.actions.map(
    (item, index) => {
      const rect: Rect = Object.freeze({
        x: cardX + CARD_PADDING,
        y: cursorY + index * (ACTION_HEIGHT + ACTION_GAP),
        width: innerWidth,
        height: ACTION_HEIGHT,
      });
      return Object.freeze({
        id: item.id,
        label: item.label,
        variant: item.variant,
        rect,
      });
    },
  );

  const topBarLabel = "第 5/12 回合";
  const topBarLabelFontSize = theme.typography.caption;
  const topBarLabelWidth = Math.ceil(
    estimateTextWidth(topBarLabel, topBarLabelFontSize) + 32,
  );
  const topBarLabelRect: Rect = Object.freeze({
    x: topBarRect.x,
    y: topBarRect.y,
    width: Math.min(topBarLabelWidth, topBarRect.width - 96),
    height: topBarRect.height,
  });

  const fieldTop = topBarRect.y + topBarRect.height + FIELD_TOP_GAP;
  const fieldRect: Rect = Object.freeze({
    x: FIELD_MARGIN,
    y: fieldTop,
    width: LOGICAL_WIDTH - FIELD_MARGIN * 2,
    height: Math.max(0, contentBottom - fieldTop - FIELD_MARGIN),
  });

  return Object.freeze({
    definition,
    safeTop,
    safeBottom,
    logicalHeight,
    contentTop,
    contentBottom,
    topBarRect,
    topBarLabel,
    topBarLabelRect,
    timerLabel: "—",
    timerRect: Object.freeze({
      x: topBarRect.x + topBarRect.width - 88,
      y: topBarRect.y,
      width: 88,
      height: topBarRect.height,
    }),
    fieldRect,
    fieldLabel: "战场背景（保留页静态占位）",
    cardRect,
    titleY,
    titleFontSize,
    titleLineHeight,
    titleLines: Object.freeze(titleLines),
    badgeRect,
    badgeFontSize,
    badgeLabel,
    messageY,
    messageFontSize,
    messageLineHeight,
    messageLines: Object.freeze(messageLines),
    footnoteY,
    footnoteFontSize,
    footnoteLineHeight,
    footnoteLines: Object.freeze(footnoteLines),
    actions: Object.freeze(actions),
  });
}

export function drawReconnectPage(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  layout: ReconnectLayout,
): void {
  const { definition } = layout;
  context.save();
  context.fillStyle = token(theme, "bg/base");
  context.fillRect(0, 0, LOGICAL_WIDTH, layout.logicalHeight);
  context.restore();

  const backdropAlpha = definition.presentation === "overlay" ? 0.35 : 1;
  context.save();
  context.globalAlpha = backdropAlpha;
  fillRoundedRect(
    context,
    layout.topBarRect.x,
    layout.topBarRect.y,
    layout.topBarRect.width,
    layout.topBarRect.height,
    16,
    token(theme, "bg/raised"),
  );
  fillRoundedRect(
    context,
    layout.topBarLabelRect.x,
    layout.topBarLabelRect.y,
    layout.topBarLabelRect.width,
    layout.topBarLabelRect.height,
    16,
    token(theme, "bg/raised2"),
  );
  drawText(
    context,
    layout.topBarLabel,
    layout.topBarLabelRect.x + layout.topBarLabelRect.width / 2,
    layout.topBarLabelRect.y + layout.topBarLabelRect.height / 2,
    {
      size: theme.typography.caption,
      color: token(theme, "text/primary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
    },
  );
  drawText(
    context,
    layout.timerLabel,
    layout.timerRect.x + layout.timerRect.width / 2,
    layout.timerRect.y + layout.timerRect.height / 2,
    {
      size: theme.typography.h3,
      color: token(theme, "text/secondary"),
      align: "center",
      baseline: "middle",
    },
  );
  fillRoundedRect(
    context,
    layout.fieldRect.x,
    layout.fieldRect.y,
    layout.fieldRect.width,
    layout.fieldRect.height,
    theme.radius.panel,
    token(theme, "bg/raised"),
  );
  drawUiSprite(
    context,
    "comp_loading_indicator",
    "connect",
    {
      x: layout.fieldRect.x + (layout.fieldRect.width - Math.min(320, layout.fieldRect.width)) / 2,
      y: layout.fieldRect.y + 16,
      width: Math.min(320, layout.fieldRect.width),
      height: Math.min(120, layout.fieldRect.height - 32),
    },
    { alpha: 0.36 },
  );
  drawText(
    context,
    layout.fieldLabel,
    layout.fieldRect.x + layout.fieldRect.width / 2,
    layout.fieldRect.y + layout.fieldRect.height / 2,
    {
      size: theme.typography.body,
      color: token(theme, "text/disabled"),
      align: "center",
      baseline: "middle",
    },
  );
  context.restore();

  if (definition.presentation === "overlay") {
    context.save();
    context.globalAlpha = OVERLAY_MASK_ALPHA;
    context.fillStyle = token(theme, "bg/overlay");
    context.fillRect(0, 0, LOGICAL_WIDTH, layout.logicalHeight);
    context.restore();
  }

  const card = layout.cardRect;
  fillRoundedRect(
    context,
    card.x,
    card.y,
    card.width,
    card.height,
    theme.radius.overlay,
    token(theme, "bg/selected"),
  );
  strokeRoundedRect(
    context,
    card.x,
    card.y,
    card.width,
    card.height,
    theme.radius.overlay,
    token(theme, "line/strong"),
    theme.stroke.l2,
  );
  drawUiSprite(
    context,
    "empty_state_icons",
    "empty_disconnected@2x",
    {
      x: LOGICAL_WIDTH / 2 - 48,
      y: card.y + 12,
      width: 96,
      height: 96,
    },
  );

  for (let index = 0; index < layout.titleLines.length; index += 1) {
    drawText(
      context,
      layout.titleLines[index],
      LOGICAL_WIDTH / 2,
      layout.titleY + index * layout.titleLineHeight,
      {
        size: layout.titleFontSize,
        color: token(theme, "text/primary"),
        weight: "bold",
        align: "center",
        baseline: "top",
        family: "serif",
      },
    );
  }

  if (layout.badgeRect && layout.badgeLabel) {
    const badge = layout.badgeRect;
    fillRoundedRect(
      context,
      badge.x,
      badge.y,
      badge.width,
      badge.height,
      badge.height / 2,
      token(theme, "enemy/red"),
    );
    drawText(
      context,
      layout.badgeLabel,
      badge.x + badge.width / 2,
      badge.y + badge.height / 2,
      {
        size: layout.badgeFontSize,
        color: token(theme, "text/on-primary"),
        weight: "bold",
        align: "center",
        baseline: "middle",
      },
    );
  }

  for (let index = 0; index < layout.messageLines.length; index += 1) {
    drawText(
      context,
      layout.messageLines[index],
      LOGICAL_WIDTH / 2,
      layout.messageY + index * layout.messageLineHeight,
      {
        size: layout.messageFontSize,
        color: token(theme, "text/secondary"),
        align: "center",
        baseline: "top",
      },
    );
  }

  if (layout.footnoteY !== null) {
    for (let index = 0; index < layout.footnoteLines.length; index += 1) {
      drawText(
        context,
        layout.footnoteLines[index],
        LOGICAL_WIDTH / 2,
        layout.footnoteY + index * layout.footnoteLineHeight,
        {
          size: layout.footnoteFontSize,
          color: token(theme, "text/secondary"),
          align: "center",
          baseline: "top",
        },
      );
    }
  }

  for (const button of layout.actions) {
    drawButton(context, theme, {
      id: `reconnect-${button.id}`,
      rect: button.rect,
      label: button.label,
      variant: button.variant,
    });
  }
}

export function hitTestReconnect(
  layout: ReconnectLayout,
  x: number,
  y: number,
): ReconnectActionId | null {
  for (const button of layout.actions) {
    if (
      hitTestButton(
        {
          id: `reconnect-${button.id}`,
          rect: button.rect,
          label: button.label,
          variant: button.variant,
        },
        x,
        y,
      )
    ) {
      return button.id;
    }
  }
  return null;
}

export interface ReconnectActionEvent {
  readonly stateId: ReconnectStateId;
  readonly frameId: ReconnectFrameId;
  readonly screenId: typeof RECONNECT_SCREEN_ID;
  readonly actionId: ReconnectActionId;
  readonly label: string;
  readonly firstVersionReachable: typeof RECONNECT_FIRST_VERSION_REACHABLE;
}

export interface ReconnectPageOptions {
  readonly onAction?: (event: ReconnectActionEvent) => void;
  readonly onEnter?: (definition: ReconnectStateDefinition) => void;
  readonly preferences?: UiPreferences;
  readonly theme?: UiTheme;
  readonly systemInfo?: PlatformSystemInfo;
}

export interface ReconnectPageState {
  readonly stateId: ReconnectStateId;
  readonly frameId: ReconnectFrameId;
  readonly screenId: typeof RECONNECT_SCREEN_ID;
  readonly pageId: string;
  readonly name: string;
  readonly retainedNote: typeof RECONNECT_RETAINED_NOTE;
  readonly firstVersionReachable: typeof RECONNECT_FIRST_VERSION_REACHABLE;
  readonly actionCalls: number;
  readonly lastAction: ReconnectActionId | null;
  readonly backCalls: number;
  readonly entered: boolean;
  readonly safeArea: SafeAreaInsets;
}

export interface ReconnectPage extends Page {
  readonly definition: ReconnectStateDefinition;
  getState(): ReconnectPageState;
}

export function createReconnectPage(
  stateOrFrame: ReconnectStateId | ReconnectFrameId,
  options: ReconnectPageOptions = {},
): ReconnectPage {
  const definition = getReconnectDefinition(stateOrFrame);
  const theme = options.theme ?? createTheme(options.preferences);
  let safeArea: SafeAreaInsets = Object.freeze({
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
  let actionCalls = 0;
  let lastAction: ReconnectActionId | null = null;
  let backCalls = 0;
  let entered = false;

  const page: ReconnectPage = {
    id: RECONNECT_PAGE_ID,
    definition,
    onEnter() {
      entered = true;
      options.onEnter?.(definition);
    },
    render(frame: RenderContext) {
      safeArea = computeSafeAreaInsets(options.systemInfo, frame.viewport);
      const layout = computeReconnectLayout(theme, definition.stateId, {
        safeTop: safeArea.topStart,
        safeBottom: safeArea.bottomSafe,
        logicalHeight: safeArea.logicalHeight,
      });
      drawReconnectPage(frame.context, theme, layout);
    },
    onInput(input: TouchInput) {
      if (input.type !== "tap") {
        return false;
      }
      const layout = computeReconnectLayout(theme, definition.stateId, {
        safeTop: safeArea.topStart,
        safeBottom: safeArea.bottomSafe,
        logicalHeight: safeArea.logicalHeight,
      });
      const actionId = hitTestReconnect(layout, input.x, input.y);
      if (!actionId) {
        return false;
      }
      actionCalls += 1;
      lastAction = actionId;
      const actionDef = definition.actions.find(
        (item) => item.id === actionId,
      );
      options.onAction?.({
        stateId: definition.stateId,
        frameId: definition.frameId,
        screenId: definition.screenId,
        actionId,
        label: actionDef?.label ?? actionId,
        firstVersionReachable: definition.firstVersionReachable,
      });
      return true;
    },
    handleBack() {
      backCalls += 1;
      return true;
    },
    getState() {
      return Object.freeze({
        stateId: definition.stateId,
        frameId: definition.frameId,
        screenId: definition.screenId,
        pageId: page.id,
        name: definition.name,
        retainedNote: definition.retainedNote,
        firstVersionReachable: definition.firstVersionReachable,
        actionCalls,
        lastAction,
        backCalls,
        entered,
        safeArea,
      });
    },
  };
  return page;
}

export type OpenReconnectPageOptions = ReconnectPageOptions;

export function openReconnectPage(
  app: AppShell,
  stateOrFrame: ReconnectStateId | ReconnectFrameId,
  options: OpenReconnectPageOptions = {},
): ReconnectPage {
  const page = createReconnectPage(stateOrFrame, options);
  app.pushPage(page);
  return page;
}
