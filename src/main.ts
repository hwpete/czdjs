import { createApp } from "./app/index.ts";
import type { AppShell } from "./app/index.ts";
import {
  RUNTIME_RESOURCE_MANIFEST,
  createDouyinResourceHost,
  createResourceCatalog,
  createResourceLoader,
} from "./assets/index.ts";
import { loadValidatedTables } from "./config/loaded-tables.ts";
import { runBootLoad } from "./core/boot/index.ts";
import { createMetaCatalog, createMetaService } from "./core/meta/index.ts";
import { createSaveStore } from "./core/save/index.ts";
import { createDouyinPlatform } from "./platform/douyin/index.ts";
import {
  createBootPage,
  createHomePage,
  openMatchPage,
  openTutorialPage,
} from "./view/pages/index.ts";
import type {
  HomeMatchEvent,
  HomePage,
  MatchPage,
  TutorialPage,
} from "./view/pages/index.ts";
import runtimeConfig from "../config/runtime.json";

const log = (message: string): void => {
  const scope = globalThis as unknown as {
    console?: { log?: (...values: unknown[]) => void };
  };
  scope.console?.log?.(message);
};
const logError = (message: string): void => {
  const scope = globalThis as unknown as {
    console?: { error?: (...values: unknown[]) => void };
  };
  scope.console?.error?.(message);
};

const platform = createDouyinPlatform();
const resourceLoader = createResourceLoader({
  catalog: createResourceCatalog(RUNTIME_RESOURCE_MANIFEST),
  host: createDouyinResourceHost(),
});
const saveStore = createSaveStore(platform, {
  configVersion: runtimeConfig.configVersion,
});
const loadedTables = loadValidatedTables();
if (!loadedTables.ok) {
  logError(`[CZDJS] runtime config tables unavailable: ${loadedTables.message}`);
}
const tables = loadedTables.ok ? loadedTables.tables : {};
const metaService = (() => {
  if (!loadedTables.ok) return null;
  try {
    return createMetaService({
      store: saveStore,
      platform,
      catalog: createMetaCatalog(tables),
    });
  } catch (error) {
    logError(
      `[CZDJS] meta service unavailable: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
    return null;
  }
})();

const exitMiniProgram = (source: string): void => {
  const exited = platform.lifecycle.exitMiniProgram();
  if (!exited.ok) {
    logError(
      `[CZDJS] exitMiniProgram failed source=${source} code=${exited.code} message=${exited.message}`,
    );
  }
};

let app: AppShell;
let homePage: HomePage | null = null;
let matchPage: MatchPage | null = null;
let tutorialPage: TutorialPage | null = null;

const showHome = (teachingPaused: boolean): void => {
  const home = ensureHomePage();
  home.refresh();
  home.setTeachingPaused(teachingPaused);
  app.replacePage(home);
};

const startTutorial = (mode: "forced" | "replay"): void => {
  const progress = metaService?.getTeachingProgress() ?? null;
  const initialCompletedSteps =
    mode === "forced" && progress ? [...progress.completedSteps] : [];
  tutorialPage = openTutorialPage(app, {
    tables,
    mode,
    initialCompletedSteps,
    onStepComplete(step) {
      const saved = metaService?.completeTeachingStep(step);
      if (saved && !saved.ok) {
        logError(
          `[CZDJS] tutorial progress save failed step=${step} code=${saved.code} message=${saved.message}`,
        );
        return;
      }
      log(
        `[CZDJS] tutorial step completed step=${step}/6 already=${String(
          saved?.ok ? saved.value.alreadyCompleted : false,
        )}`,
      );
    },
    onCompleted(event) {
      log(
        `[CZDJS] tutorial completed mode=${event.mode} steps=${event.completedSteps.join(",")} rewards=0`,
      );
    },
    onPaused(event) {
      log(
        `[CZDJS] tutorial paused step=${event.step} steps=${event.completedSteps.join(",")}`,
      );
      showHome(true);
    },
    onSkipConfirmed(event) {
      log(`[CZDJS] tutorial skipped step=${event.step}`);
      showHome(false);
    },
    onReturnHome(event) {
      log(`[CZDJS] tutorial return home completed=${String(event.completed)}`);
      showHome(false);
    },
    onExit(event) {
      log(`[CZDJS] tutorial exit step=${event.step} mode=${event.mode}`);
      showHome(false);
    },
  });
  const scope = globalThis as unknown as { __tutorialPage__?: TutorialPage };
  scope.__tutorialPage__ = tutorialPage;
};

const openMatchFromHome = (event: HomeMatchEvent): void => {
  log(
    `[CZDJS] home start-match mode=${event.mode} generals=${event.selectedGeneralIds.join(",")}`,
  );
  matchPage = openMatchPage(app, {
    tables,
    playerGeneralIds: event.selectedGeneralIds,
    onPhaseChange(phaseEvent) {
      log(
        `[CZDJS] match phase=${phaseEvent.phase} state=${phaseEvent.stateId} attempt=${phaseEvent.attempt}`,
      );
    },
    onCancelMatch(cancelEvent) {
      log(
        `[CZDJS] match cancel reason=${cancelEvent.reason} resourcesConsumed=${String(cancelEvent.resourcesConsumed)} lossRecorded=${String(cancelEvent.lossRecorded)}`,
      );
    },
    onEnterBattle(enterEvent) {
      log(
        `[CZDJS] match enter-battle source=${enterEvent.source} player=${enterEvent.playerGeneralIds.join(",")} ai=${enterEvent.aiGeneralIds.join(",")} route=SCR-05 pending B-13/B-14 integration`,
      );
    },
  });
  const scope = globalThis as unknown as { __matchPage__?: MatchPage };
  scope.__matchPage__ = matchPage;
};

const ensureHomePage = (): HomePage => {
  if (homePage) return homePage;
  homePage = createHomePage({
    app,
    tables,
    saveStore,
    onStartMatch(event) {
      openMatchFromHome(event);
    },
    onRequireTeaching() {
      log("[CZDJS] home teaching required: route SCR-11 tutorial forced");
      startTutorial("forced");
    },
    onContinueTeaching() {
      log("[CZDJS] home continue-teaching: route SCR-11 tutorial forced");
      startTutorial("forced");
    },
    onOpenTutorial() {
      log("[CZDJS] home replay-tutorial: route SCR-11 tutorial replay");
      startTutorial("replay");
    },
    onExitConfirmed(event) {
      if (event.action === "confirm") {
        exitMiniProgram("home");
      }
    },
    onNavigate(target) {
      log(`[CZDJS] home navigate=${target}`);
    },
    onNotice(notice) {
      log(`[CZDJS] home notice=${notice.stateId} ${notice.text}`);
    },
  });
  const scope = globalThis as unknown as { __homePage__?: HomePage };
  scope.__homePage__ = homePage;
  return homePage;
};

const bootPage = createBootPage({
  load: () =>
    runBootLoad({
      resources: resourceLoader,
      save: saveStore,
    }),
  onBack(event) {
    exitMiniProgram(event.source);
  },
  onRoute(event) {
    log(
      `[CZDJS] boot route=${event.route} teachingCompleted=${String(event.teachingCompleted)}`,
    );
    if (event.route === "SCR-01") {
      const home = ensureHomePage();
      app.replacePage(home);
    } else if (event.route === "SCR-11") {
      startTutorial("forced");
    }
  },
});

app = createApp({
  platform,
  root: bootPage,
});
const booted = app.boot();
if (!booted.ok) {
  logError(
    `[CZDJS] app boot degraded code=${booted.code} message=${booted.message}`,
  );
}

const scope = globalThis as unknown as {
  __bootPage__?: typeof bootPage;
  __homePage__?: HomePage;
  __matchPage__?: MatchPage | null;
  __tutorialPage__?: TutorialPage;
  __gameAutomation__?: {
    getState: () => {
      readonly app: ReturnType<AppShell["getState"]>;
      readonly boot: ReturnType<typeof bootPage.getState>;
      readonly home: ReturnType<HomePage["getState"]> | null;
      readonly match: ReturnType<MatchPage["getState"]> | null;
      readonly tutorial: ReturnType<TutorialPage["getState"]> | null;
    };
  };
};
scope.__bootPage__ = bootPage;
scope.__gameAutomation__ = {
  getState: () => ({
    app: app.getState(),
    boot: bootPage.getState(),
    home: homePage ? homePage.getState() : null,
    match: matchPage ? matchPage.getState() : null,
    tutorial: tutorialPage ? tutorialPage.getState() : null,
  }),
};
