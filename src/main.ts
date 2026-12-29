import {
  RUNTIME_RESOURCE_MANIFEST,
  createDouyinResourceHost,
  createResourceCatalog,
  createResourceLoader,
} from "./assets/index.ts";
import { loadValidatedTables } from "./config/loaded-tables.ts";
import { createSaveStore } from "./core/save/index.ts";
import { createUiArt } from "./view/ui/assets.ts";
import { createGameRuntime } from "./game/runtime.ts";
import { createDouyinPlatform } from "./platform/douyin/index.ts";
import runtimeConfig from "../config/runtime.json";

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
const uiArt = createUiArt(resourceLoader);
const loadedTables = loadValidatedTables();
if (!loadedTables.ok) {
  logError(`[CZDJS] runtime config tables unavailable: ${loadedTables.message}`);
}
const runtime = createGameRuntime({
  platform,
  resources: resourceLoader,
  tables: loadedTables.ok ? loadedTables.tables : {},
  configVersion: runtimeConfig.configVersion,
  saveStore,
  uiArt,
});
const booted = runtime.boot();
if (!booted.ok) {
  logError(
    `[CZDJS] app boot degraded code=${booted.code ?? "unknown"} message=${booted.message ?? ""}`,
  );
}

const scope = globalThis as unknown as Record<string, unknown>;
const definePage = (name: string, get: () => unknown): void => {
  Object.defineProperty(scope, name, {
    configurable: true,
    enumerable: true,
    get,
  });
};
definePage("__bootPage__", () => runtime.getPages().boot);
definePage("__homePage__", () => runtime.getPages().home);
definePage("__matchPage__", () => runtime.getPages().match);
definePage("__prepPage__", () => runtime.getPages().prep);
definePage("__techPage__", () => runtime.getPages().tech);
definePage("__revealPage__", () => runtime.getPages().reveal);
definePage("__battlePage__", () => runtime.getPages().battle);
definePage("__resultPage__", () => runtime.getPages().result);
scope.__gameAutomation__ = {
  getState: () => runtime.getState(),
  flushRoutes: () => runtime.flushRoutes(),
  showResultAgain: () => runtime.showResultAgain(),
};
