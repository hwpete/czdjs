import { createApp } from "./app/index.ts";
import type { AppShell } from "./app/index.ts";
import {
  RUNTIME_RESOURCE_MANIFEST,
  createDouyinResourceHost,
  createResourceCatalog,
  createResourceLoader,
} from "./assets/index.ts";
import { runBootLoad } from "./core/boot/index.ts";
import { createSaveStore } from "./core/save/index.ts";
import { createDouyinPlatform } from "./platform/douyin/index.ts";
import { createBootPage } from "./view/pages/index.ts";
import runtimeConfig from "../config/runtime.json";

const platform = createDouyinPlatform();
const resourceLoader = createResourceLoader({
  catalog: createResourceCatalog(RUNTIME_RESOURCE_MANIFEST),
  host: createDouyinResourceHost(),
});
const saveStore = createSaveStore(platform, {
  configVersion: runtimeConfig.configVersion,
});

const bootPage = createBootPage({
  load: () =>
    runBootLoad({
      resources: resourceLoader,
      save: saveStore,
    }),
  onBack(event) {
    const scope = globalThis as unknown as {
      console?: {
        log?: (...values: unknown[]) => void;
        error?: (...values: unknown[]) => void;
      };
    };
    const exited = platform.lifecycle.exitMiniProgram();
    if (!exited.ok) {
      scope.console?.error?.(
        `[CZDJS] exitMiniProgram failed source=${event.source} code=${exited.code} message=${exited.message}`,
      );
    }
  },
  onRoute(event) {
    const scope = globalThis as unknown as {
      console?: { log?: (...values: unknown[]) => void };
    };
    scope.console?.log?.(
      `[CZDJS] boot route=${event.route} teachingCompleted=${String(event.teachingCompleted)}`,
    );
  },
});

const app: AppShell = createApp({
  platform,
  root: bootPage,
});
const booted = app.boot();
if (!booted.ok) {
  const scope = globalThis as unknown as {
    console?: { error?: (...values: unknown[]) => void };
  };
  scope.console?.error?.(
    `[CZDJS] app boot degraded code=${booted.code} message=${booted.message}`,
  );
}

const scope = globalThis as unknown as {
  __bootPage__?: typeof bootPage;
  __gameAutomation__?: {
    getState: () => {
      readonly app: ReturnType<AppShell["getState"]>;
      readonly boot: ReturnType<typeof bootPage.getState>;
    };
  };
};
scope.__bootPage__ = bootPage;
scope.__gameAutomation__ = {
  getState: () => ({
    app: app.getState(),
    boot: bootPage.getState(),
  }),
};
