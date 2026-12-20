import type { AppShell, AppShellOptions } from "../../app/index.ts";
import { createApp } from "../../app/index.ts";
import type { Page, RenderContext, TouchInput } from "../../app/types.ts";
import type { Platform } from "../../platform/types.ts";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../canvas/viewport.ts";
import { drawButton, hitTestButton } from "../ui/button.ts";
import type { ButtonSpec, ButtonVariant } from "../ui/button.ts";
import {
  drawText,
  estimateTextWidth,
  fillRoundedRect,
  strokeRoundedRect,
  wrapTextLines,
} from "../ui/draw.ts";
import type { Rect } from "../ui/nine-slice.ts";
import { computeSafeAreaInsets } from "../ui/safe-area.ts";
import type { SafeAreaInsets } from "../ui/safe-area.ts";
import { drawTitleBar, layoutTitleBar } from "../ui/title-bar.ts";
import type { TitleBarLayout } from "../ui/title-bar.ts";
import { createTheme, token } from "../ui/tokens.ts";
import type { UiPreferences, UiTheme } from "../ui/tokens.ts";
import {
  CONFIRM_SCENE_DEFINITIONS,
  getConfirmScene,
  openConfirmScene,
} from "./confirm.ts";
import type {
  ConfirmDialogOverlay,
  ConfirmResolveEvent,
  ConfirmSceneDefinition,
  ConfirmScreenId,
} from "./confirm.ts";

export const CONFIRM_DEMO_PAGE_ID = "B-09-entry";
export const CONFIRM_DEMO_TITLE = "B-09 退出/确认预览";
export const CONFIRM_DEMO_ROUND_SECONDS = 15;

export type ConfirmDemoEntryId =
  | "exit"
  | "quit-game"
  | "cancel-match"
  | "restore-defaults"
  | "clear-save";

export interface ConfirmDemoEntryDefinition {
  readonly id: ConfirmDemoEntryId;
  readonly sceneId: string;
  readonly label: string;
  readonly variant: ButtonVariant;
}

export const CONFIRM_DEMO_ENTRIES: readonly ConfirmDemoEntryDefinition[] =
  Object.freeze([
    Object.freeze({
      id: "exit",
      sceneId: "SCR13-E01",
      label: "退出本局（SCR-13）",
      variant: "primary",
    }),
    Object.freeze({
      id: "quit-game",
      sceneId: "quit-game",
      label: "退出游戏（OVL-04）",
      variant: "secondary",
    }),
    Object.freeze({
      id: "cancel-match",
      sceneId: "cancel-match",
      label: "取消匹配（OVL-04，非危险）",
      variant: "secondary",
    }),
    Object.freeze({
      id: "restore-defaults",
      sceneId: "restore-defaults",
      label: "恢复默认设置（OVL-04，非危险）",
      variant: "secondary",
    }),
    Object.freeze({
      id: "clear-save",
      sceneId: "clear-save",
      label: "清除存档（OVL-04，危险）",
      variant: "secondary",
    }),
  ]);

const DEMO_NOTE =
  "阶段 5 临时验收入口：B-02 首页/主界面接入后替换。仅演示 SCR-13 与 OVL-04 弹层交互；不执行退出、清档、恢复默认或离局结算，点弹层外/返回键等同取消。";
const ENTRY_X = 95;
const ENTRY_WIDTH = 560;
const ENTRY_HEIGHT = 96;
const ENTRY_GAP = 14;
const PILL_HEIGHT = 56;
const PILL_INSET = 20;

export interface ConfirmDemoLayout {
  readonly titleBar: TitleBarLayout;
  readonly roundPillRect: Rect;
  readonly roundPillLabel: string;
  readonly timerPillRect: Rect;
  readonly timerPillFontSize: number;
  readonly noteY: number;
  readonly noteFontSize: number;
  readonly noteLineHeight: number;
  readonly noteLines: readonly string[];
  readonly entries: Readonly<Record<ConfirmDemoEntryId, Rect>>;
  readonly resultY: number;
  readonly resultFontSize: number;
  readonly resultLineHeight: number;
}

export function computeConfirmDemoLayout(
  theme: UiTheme,
  options: { readonly safeTop?: number; readonly safeBottom?: number } = {},
): ConfirmDemoLayout {
  const safeTop = Math.max(0, options.safeTop ?? 0);
  const titleBar = layoutTitleBar(theme, {
    width: LOGICAL_WIDTH,
    safeTop,
    hasBack: false,
    title: CONFIRM_DEMO_TITLE,
  });
  const pillTop = titleBar.totalHeight + 24;
  const roundPillLabel = "第 5/10 回合 · 备战";
  const pillFontSize = theme.typography.caption;
  const roundPillWidth = Math.min(
    LOGICAL_WIDTH - PILL_INSET * 2 - 200,
    Math.ceil(estimateTextWidth(roundPillLabel, pillFontSize) + 32),
  );
  const roundPillRect: Rect = Object.freeze({
    x: PILL_INSET,
    y: pillTop,
    width: roundPillWidth,
    height: PILL_HEIGHT,
  });
  const timerPillRect: Rect = Object.freeze({
    x: LOGICAL_WIDTH - PILL_INSET - 176,
    y: pillTop,
    width: 176,
    height: PILL_HEIGHT,
  });

  const noteFontSize = theme.typography.caption;
  const noteLineHeight = Math.round(noteFontSize * theme.lineHeight);
  const noteY = pillTop + PILL_HEIGHT + 20;
  const noteLines = wrapTextLines(
    DEMO_NOTE,
    noteFontSize,
    LOGICAL_WIDTH - ENTRY_X * 2,
    4,
  );
  const entriesTop = noteY + noteLines.length * noteLineHeight + 24;
  const entries = {} as Record<ConfirmDemoEntryId, Rect>;
  for (let index = 0; index < CONFIRM_DEMO_ENTRIES.length; index += 1) {
    const entry = CONFIRM_DEMO_ENTRIES[index];
    entries[entry.id] = Object.freeze({
      x: ENTRY_X,
      y: entriesTop + index * (ENTRY_HEIGHT + ENTRY_GAP),
      width: ENTRY_WIDTH,
      height: ENTRY_HEIGHT,
    });
  }
  const resultFontSize = theme.typography.caption;
  const resultLineHeight = Math.round(resultFontSize * theme.lineHeight);
  const resultY =
    entriesTop +
    CONFIRM_DEMO_ENTRIES.length * ENTRY_HEIGHT +
    (CONFIRM_DEMO_ENTRIES.length - 1) * ENTRY_GAP +
    28;
  return Object.freeze({
    titleBar,
    roundPillRect,
    roundPillLabel,
    timerPillRect,
    timerPillFontSize: pillFontSize,
    noteY,
    noteFontSize,
    noteLineHeight,
    noteLines: Object.freeze(noteLines),
    entries: Object.freeze(entries),
    resultY,
    resultFontSize,
    resultLineHeight,
  });
}

export interface ConfirmDemoState {
  readonly currentPageId: string | null;
  readonly pageStack: readonly string[];
  readonly overlayIds: readonly string[];
  readonly openedScenes: readonly string[];
  readonly lastOutcome: ConfirmResolveEvent | null;
  readonly lastAction: string;
  readonly remainingSeconds: number;
  readonly countdownLabel: string;
  readonly countdownUrgent: boolean;
  readonly entryClicks: Readonly<Record<ConfirmDemoEntryId, number>>;
}

export interface ConfirmDemoApp extends AppShell {
  getConfirmDemoState(): ConfirmDemoState;
}

export interface ConfirmDemoOptions {
  readonly preferences?: UiPreferences;
  readonly now?: () => number;
  readonly scheduler?: AppShellOptions["scheduler"];
}

function remainingLabel(seconds: number): string {
  return `剩余 ${seconds}s`;
}

export function createConfirmDemoApp(
  platform: Platform,
  options: ConfirmDemoOptions = {},
): ConfirmDemoApp {
  const theme = createTheme(options.preferences);
  const now = options.now ?? Date.now;
  const startedAt = now();
  const systemInfoResult = platform.canvas.getSystemInfo();
  const systemInfo = systemInfoResult.ok ? systemInfoResult.value : undefined;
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
  const entryClicks: Record<ConfirmDemoEntryId, number> = {
    exit: 0,
    "quit-game": 0,
    "cancel-match": 0,
    "restore-defaults": 0,
    "clear-save": 0,
  };
  let openedScenes: string[] = [];
  let lastOutcome: ConfirmResolveEvent | null = null;
  let lastAction = "尚未操作：点按按钮查看 SCR-13 / OVL-04 弹层";
  let activeOverlay: ConfirmDialogOverlay | null = null;
  let app: ConfirmDemoApp | null = null;

  const remainingSeconds = (): number =>
    Math.max(0, CONFIRM_DEMO_ROUND_SECONDS - (now() - startedAt) / 1000);
  const remainingWholeSeconds = (): number =>
    Math.ceil(remainingSeconds());

  const buildEntryButtons = (layout: ConfirmDemoLayout): ButtonSpec[] =>
    CONFIRM_DEMO_ENTRIES.map((entry) => ({
      id: `confirm-entry-${entry.id}`,
      rect: layout.entries[entry.id],
      label: entry.label,
      variant: entry.variant,
    }));

  const rootPage: Page = {
    id: CONFIRM_DEMO_PAGE_ID,
    render(frame: RenderContext) {
      safeArea = computeSafeAreaInsets(systemInfo, frame.viewport);
      const layout = computeConfirmDemoLayout(theme, {
        safeTop: safeArea.topStart,
        safeBottom: safeArea.bottomSafe,
      });
      const context = frame.context;
      context.save();
      context.fillStyle = token(theme, "bg/base");
      context.fillRect(0, 0, LOGICAL_WIDTH, frame.logicalHeight);
      context.restore();
      drawTitleBar(context, theme, {
        width: LOGICAL_WIDTH,
        safeTop: layout.titleBar.safeTop,
        hasBack: false,
        title: CONFIRM_DEMO_TITLE,
      });

      const round = layout.roundPillRect;
      fillRoundedRect(
        context,
        round.x,
        round.y,
        round.width,
        round.height,
        round.height / 2,
        token(theme, "bg/raised"),
      );
      strokeRoundedRect(
        context,
        round.x,
        round.y,
        round.width,
        round.height,
        round.height / 2,
        token(theme, "line/strong"),
        theme.stroke.l1,
      );
      drawText(
        context,
        layout.roundPillLabel,
        round.x + round.width / 2,
        round.y + round.height / 2,
        {
          size: layout.timerPillFontSize,
          color: token(theme, "text/primary"),
          weight: "bold",
          align: "center",
          baseline: "middle",
        },
      );

      const seconds = remainingWholeSeconds();
      const timer = layout.timerPillRect;
      fillRoundedRect(
        context,
        timer.x,
        timer.y,
        timer.width,
        timer.height,
        timer.height / 2,
        token(theme, seconds <= 5 ? "sem/danger" : "bg/selected"),
      );
      strokeRoundedRect(
        context,
        timer.x,
        timer.y,
        timer.width,
        timer.height,
        timer.height / 2,
        token(theme, seconds <= 5 ? "sem/danger" : "line/strong"),
        theme.stroke.l1,
      );
      drawText(
        context,
        remainingLabel(seconds),
        timer.x + timer.width / 2,
        timer.y + timer.height / 2,
        {
          size: layout.timerPillFontSize,
          color: token(
            theme,
            seconds <= 5 ? "text/on-primary" : "text/primary",
          ),
          weight: "bold",
          align: "center",
          baseline: "middle",
        },
      );

      for (let index = 0; index < layout.noteLines.length; index += 1) {
        drawText(
          context,
          layout.noteLines[index],
          ENTRY_X,
          layout.noteY + index * layout.noteLineHeight,
          {
            size: layout.noteFontSize,
            color: token(theme, "text/secondary"),
            align: "left",
            baseline: "top",
          },
        );
      }
      for (const spec of buildEntryButtons(layout)) {
        drawButton(context, theme, spec);
      }
      drawText(
        context,
        lastAction,
        ENTRY_X,
        layout.resultY,
        {
          size: layout.resultFontSize,
          color: token(theme, "text/primary"),
          align: "left",
          baseline: "top",
        },
      );
    },
    onInput(input: TouchInput) {
      if (input.type !== "tap" || !app) {
        return false;
      }
      const layout = computeConfirmDemoLayout(theme, {
        safeTop: safeArea.topStart,
        safeBottom: safeArea.bottomSafe,
      });
      for (const entry of CONFIRM_DEMO_ENTRIES) {
        const spec: ButtonSpec = {
          id: `confirm-entry-${entry.id}`,
          rect: layout.entries[entry.id],
          label: entry.label,
          variant: entry.variant,
        };
        if (!hitTestButton(spec, input.x, input.y)) {
          continue;
        }
        entryClicks[entry.id] += 1;
        openedScenes = [...openedScenes, entry.sceneId];
        const scene = getConfirmScene(entry.sceneId);
        lastAction = `已打开：${scene.name}`;
        activeOverlay = openConfirmScene(app, theme, scene, {
          remainingSeconds: scene.showCountdown
            ? remainingSeconds
            : undefined,
          onResolve(event) {
            lastOutcome = event;
            lastAction = `上次结果：${event.label} · ${event.kind}（${event.reason}）`;
          },
        });
        return true;
      }
      return false;
    },
    handleBack() {
      lastAction = "根页返回未消费：交宿主处理";
      return false;
    },
  };

  const shell = createApp({
    platform,
    root: rootPage,
    now,
    scheduler: options.scheduler,
  });
  app = shell as ConfirmDemoApp;
  app.getConfirmDemoState = (): ConfirmDemoState => {
    const seconds = remainingWholeSeconds();
    return Object.freeze({
      currentPageId: app?.getState().currentPageId ?? null,
      pageStack: app?.getState().pageStack ?? Object.freeze([]),
      overlayIds: app?.getState().overlays ?? Object.freeze([]),
      openedScenes: Object.freeze([...openedScenes]),
      lastOutcome,
      lastAction,
      remainingSeconds: seconds,
      countdownLabel: remainingLabel(seconds),
      countdownUrgent: seconds <= 5,
      entryClicks: Object.freeze({ ...entryClicks }),
    });
  };
  return app;
}

export function bootConfirmDemoApp(
  platform: Platform,
  options: ConfirmDemoOptions = {},
): ConfirmDemoApp {
  const app = createConfirmDemoApp(platform, options);
  const booted = app.boot();
  if (!booted.ok) {
    const host = globalThis as unknown as {
      console?: { error?: (...values: unknown[]) => void };
    };
    host.console?.error?.(
      `[CZDJS_B09] confirm demo boot degraded code=${booted.code} message=${booted.message}`,
    );
    return app;
  }
  const scope = globalThis as unknown as {
    __confirmDemoApp__?: ConfirmDemoApp;
    __gameAutomation__?: { getState: () => ConfirmDemoState };
  };
  scope.__confirmDemoApp__ = app;
  scope.__gameAutomation__ = {
    getState: () => app.getConfirmDemoState(),
  };
  return app;
}

export { CONFIRM_SCENE_DEFINITIONS, openConfirmScene };
export type {
  ConfirmDialogOverlay,
  ConfirmResolveEvent,
  ConfirmSceneDefinition,
  ConfirmScreenId,
};
