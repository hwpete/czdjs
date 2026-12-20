# A-02 资源加载、图集、音频/振动与包体清单

## 模块

- `src/assets/generated-manifest.ts`：由 `scripts/sync-assets.mjs` 从设计目录 `zzdjs_design` 生成；包含资源清单条目、美术图集/49 个精灵切片、折峡回阵地图元数据/地图 JSON、41 个音频事件及并发/去重/优先级字段。不要手工修改。
- `src/assets/manifest.ts`：`createResourceCatalog()` 提供按资源 ID、路径、精灵 ID、地图、音频事件查询与清单自检；`validateResourceManifest()` 校验 schema/路径/摘要/切片/事件引用。
- `src/assets/loader.ts`：`createResourceLoader({ catalog, host })` 提供 `load(id)` / `loadAll()` / `getFailures()` / `getData(id)`；缺失资源返回 `missing_resource`，字节长度/摘要不符返回 `size_mismatch` / `checksum_mismatch`，宿主加载失败返回 `load_failed`，不抛异常。
- `src/assets/audio.ts`：`createAudioService({ platform, catalog, now, onNotice })`
  - 两条总线由 `settings.music` / `settings.sfx` 独立控制，默认开；`musicVolume` / `sfxVolume` 0–100，默认 100，音乐总线增益 0.8。
  - 首手势前 `playMusic()` 只记录 `desiredBgm` 并返回 `locked`；调用 `unlock()` 后开始播放。进入页面后应在首次触摸时调用 `unlock()`。
  - 全工程仅 1 条循环 BGM；SFX 按清单 `maxInstances` / `dedupeMs` / `priority` / `preempt` 管理；单实例事件在去重窗口外截断旧实例，多实例满额且不可抢占时返回 `max_instances`；高优先级 `preempt` 事件停止更低优先级的 SFX，不打断 BGM。
  - 自动订阅 `onHide` / `onShow`：切后台暂停 BGM、清空 SFX；回前台恢复/切换到 `desiredBgm`，不重播 SFX。切后台不改变对局时钟。
  - 创建、播放或 `onError` 失败时进入静音降级：停止所有音频、一次性回调 `{ code: "audio_muted", message: "音频加载失败，已静音" }`，之后返回 `muted` 跳过播放，游戏操作继续可用。
- `src/assets/vibration.ts`：`createVibrationService({ platform, enabled })`；`vibrateCue("lock" | "formation" | "hit")` 映射 `medium` / `heavy` / `light`，`setEnabled(false)` 时静默跳过，宿主不可用/失败/抛错时静默降级并记录 `degraded` / `lastFailureCode`（保留视觉反馈）。
- `src/platform/douyin/resources.ts`：抖音图片宿主适配（`tt.createImage` 候选接口），覆盖 API 缺失、抛错、无效返回值、`onerror` 失败路径；不包含逻辑，不导入核心。
- `src/platform/local/resources.ts`：本地替身资源宿主，可注册文件/图片、`failNextLoadImage` / `failNextReadBytes` 注入失败，供单测使用。
- `scripts/sync-assets.mjs`：从 `E:\codexProject\zzdjs_design`（可用 `ZZDJS_DESIGN_DIR` 覆盖）同步 `art_design/runtime` 图集、`map_design/zhexia_huizhen_v0.1` 美术层/地图 JSON、`music_design/runtime` 41 条音频到 `assets/`，校验来源摘要并生成 `config/resources.json` 与 `src/assets/generated-manifest.ts`；`--check` 模式只读比对。
- `scripts/check-package.mjs`：升级资源清单到 schemaVersion 2，逐项校验声明资源的字节与 SHA-256、白名单外文件、分类预算（代码 1,500,000 / 配置 200,000 / 图片 1,500,000 / 音频 1,024,000；代码预算经 HuangWei 批准由 800,000 调整为 1,500,000，见 `evidence/f01/verification.md`；其余为决策 A）与首包 4 MiB / 总包 20 MiB。

## 使用示例

```ts
import {
  createAudioService,
  createDouyinResourceHost,
  createResourceCatalog,
  createResourceLoader,
  createVibrationService,
} from "./src/assets/index.ts";
import { createDouyinPlatform } from "./src/platform/douyin/index.ts";

const platform = createDouyinPlatform();
const catalog = createResourceCatalog();
const loader = createResourceLoader({
  catalog,
  host: createDouyinResourceHost(),
});
const audio = createAudioService({ platform, catalog });
const vibration = createVibrationService({ platform });

const summary = await loader.loadAll();
if (summary.failed.length > 0) {
  // B-01 加载失败态：展示脱敏错误并允许重试；可只重试失败的资源 ID。
}
// 首次用户操作时：
audio.unlock();
audio.playMusic("bgm_lobby");
audio.playSfx("ui_tap");
vibration.vibrateCue("lock");

const battleAtlas = await loader.load("art:atlas:battle");
const frame = catalog.getSprite("unit_daodun_ally_24");
// frame.rect = [sx, sy, sw, sh]，frame.logical = [w, h]，frame.anchor = [0.5, 0.5]
```

## 重新同步 / 校验

```powershell
npm.cmd run assets:sync
npm.cmd run assets:check
node --test tests/resources.test.mjs
```

`config/resources.json` 是构建与包体检查的制品清单；`src/assets/generated-manifest.ts` 是运行时内置清单。两者均由同步脚本同源生成，修改资源请改设计目录后重新执行 `assets:sync`，不要直接改生成文件。
