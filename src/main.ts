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
import { createSaveStore } from "./core/save/index.ts";
import { createDouyinPlatform } from "./platform/douyin/index.ts";
import { createBootPage, createHomePage } from "./view/pages/index.ts";
import type { HomePage } from "./view/pages/index.ts";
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

const ensureHomePage = (): HomePage => {
  if (homePage) return homePage;
  homePage = createHomePage({
    app,
    tables,
    saveStore,
    onStartMatch(event) {
      log(
        `[CZDJS] home start-match mode=${event.mode} generals=${event.selectedGeneralIds.join(",")}`,
      );
    },
    onRequireTeaching() {
      log("[CZDJS] home teaching required: route SCR-11 pending B-16 tutorial page");
    },
    onContinueTeaching() {
      log("[CZDJS] home continue-teaching pending B-16 tutorial page");
    },
    onOpenTutorial() {
      log("[CZDJS] home replay-tutorial pending B-16 tutorial page");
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
  __gameAutomation__?: {
    getState: () => {
      readonly app: ReturnType<AppShell["getState"]>;
      readonly boot: ReturnType<typeof bootPage.getState>;
      readonly home: ReturnType<HomePage["getState"]> | null;
    };
  };
};
scope.__bootPage__ = bootPage;
scope.__gameAutomation__ = {
  getState: () => ({
    app: app.getState(),
    boot: bootPage.getState(),
    home: homePage ? homePage.getState() : null,
  }),
};
