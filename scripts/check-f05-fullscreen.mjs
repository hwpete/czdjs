import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createGameRuntime } from "../src/game/runtime.ts";
import { createLocalPlatform } from "../src/platform/local/fake.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dir = path.join(ROOT, "config", "generated", "tables");
const tables = {};
for (const name of (await readdir(dir)).filter((n) => n.endsWith(".json"))) {
  tables[name.replace(/\.json$/, "")] = JSON.parse(
    await readFile(path.join(dir, name), "utf8"),
  );
}
const pending = new Map();
let nextId = 1;
const scheduler = {
  request(cb) { const id = nextId++; pending.set(id, cb); return id; },
  cancel(id) { pending.delete(id); },
  runOnce() { for (const cb of [...pending.values()]) cb(); pending.clear(); },
};
let now = 0;
const platform = createLocalPlatform({
  systemInfo: {
    screenWidth: 400,
    screenHeight: 890,
    windowWidth: 400,
    windowHeight: 890,
    pixelRatio: 3,
    safeArea: { left: 0, top: 24, right: 400, bottom: 890, width: 400, height: 866 },
    capsule: { left: 312.8, right: 392, top: 10, bottom: 42, width: 79.2, height: 32 },
  },
});
const errors = [];
const runtime = createGameRuntime({
  platform,
  resources: { loadAll: async () => ({ failed: [] }) },
  tables,
  configVersion: "2.0.1",
  now: () => now,
  scheduler,
  matchSeed: 20261220,
  onError: (message) => errors.push(message),
});
if (!runtime.boot().ok) throw new Error("boot failed");
for (let i = 0; i < 50; i += 1) {
  now += 100;
  scheduler.runOnce();
  await Promise.resolve();
}
const state = runtime.getState();
console.log(JSON.stringify({
  viewport: state.app.viewport,
  page: state.app.currentPageId,
  errors,
}, null, 2));
if (errors.length > 0) process.exit(1);
if (state.app.viewport.logicalHeight !== 1668.75) process.exit(1);
if (state.app.viewport.offsetY !== 0) process.exit(1);
