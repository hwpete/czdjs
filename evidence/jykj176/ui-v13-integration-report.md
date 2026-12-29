# JYKJ-176 F-24 UI 美术资产接入（EXT-01 阶段 1）交付说明

- 日期：2026-12-29
- 分支/提交：以最终 issue 回复中的独立提交为准
- 范围：仅运行资产迁移、转换、manifest/图集/加载与校验；**未做页面视觉替换、布局改造、业务规则/数值/存档修改，也未改设计侧目录**。

## 1. 结论

- 46 条接入清单与设计包 419 个实际文件逐行核对通过（合计 976,772 B）；另按本单明确要求纳入 U2 卡框附录 3 个只读源文件。
- 生成 25 个新的 UI v1.3 图集（合计 517,975 B，8-bit 索引 PNG + alpha tRNS）和 1 个焦点/选中态令牌 JSON；共 **352 个 UI 精灵**（46 条清单 349 个位图变体 + U2 卡框 3 个），全部写入 `assets/art/manifest.json`、`config/resources.json` 与 `src/assets/generated-manifest.ts`。
- 新目录为 `assets/art/ui-v13/`，旧 `assets/art/atlas/{battle_v01,ui_v01}.png` 保持原字节未覆盖；设计侧原文件只读未改。
- UI 图集为 `preload:false`，`ResourceLoader.loadAll()` 按原有 49 条预载，不增加阶段 1 的启动加载范围；阶段 2 通过 `loader.load(atlasResourceId)` 按需加载。
- 本地与抖音资源宿主加载路径均已有自动化测试；失败/缺省仍返回 `ResourceLoadResult` 失败对象，不抛出、不影响旧图集或页面旧绘制。

## 2. 清单核对与运行化口径

| 清单分组 | 清单行数 | 运行位图变体 | 运行时形态 |
|---|---:|---:|---|
| 字形（`glyph_business_12`） | 1 | 48 | 36 个设计提供 PNG（白字 12×32/64）+ 墨变体从 12 个 SVG 额外导出 32/64 |
| 品牌标题（`title_home_brand`） | 1 | 1 | 直接引入 750×104 PNG |
| 控件（按钮/面板/导航/模式/侧栏/Chip/分页/装饰） | 11 | 54 | 4 个分组图集：buttons/panels/nav/chips |
| HUD（城墙/血条/倒计时/受伤标记） | 4 | 31 | 1 个 `ui_v13_hud_0` 图集 |
| 阵法（`form_diagram_3`） | 1 | 6 | 直接引入 3 阵 × 144×88/288×176 PNG |
| 图标族（空态/操作/原因/装备/科技/碎片） | 7 | 126 | 设计提供 1×/2× PNG；按族分 6 个图集 |
| 卡片与进度条 | 2 | 13 | `ui_v13_bars_0` 图集 |
| 组件 | 18 | 70 | 11 个 `ui_v13_components_*` 图集（按 1024px 宽/1024px 高上限确定性货架打包） |
| 焦点/选中态（`focus_selection_states`） | 1 | 0 | CSS/令牌转为 `assets/art/ui-v13/tokens/focus_selection_states.json`，不导位图 |
| **46 条合计** | **46** | **349** | 25 个图集 + 1 个令牌 JSON |
| U2 卡框附录（不计入 46 条） | 1 | 3 | `glyph_card_frames_v1` 106×106 只读基准 SVG 导出；写入 128×144/84×106 适配预设 |

逐条“资产 ID → 图集坐标 → 逻辑尺寸/缩放 → 锚点 → 九宫切片/预设 → 用途/页面 → 源文件统计”的完整清单见：

- `evidence/jykj176/ui-v13-asset-map.csv`（47 条数据行：46 条清单 + U2 附录，可直接供阶段 2 对照）
- `evidence/jykj176/ui-v13-asset-map.json`（机器可读，含每个变体的完整 source/rect/logical/anchor/scale/slice）
- `evidence/jykj176/ui-v13-conversion-manifest.json`（422 个源文件的 SHA-256、字节、归类、输出映射与参数）
- `evidence/jykj176/ui-v13-atlas-preview.png`（25 个图集缩略总览，深底预乘透明度仅供核对）

### 2.1 切片、锚点与关键尺寸

- 九宫切片元组顺序固定为 `[left, top, right, bottom]`。
- `button_primary_9slice` / `button_secondary_9slice` / `button_danger_9slice`：全部变体 `[26,26,26,26]`。
- `panel_dialog`：默认 `[26,26,26,26]`；`detail_sheet_9slice` 单独覆盖 `[34,34,34,26]`（清单备注 T34/B26/L34/R34）。
- `decor_cloud_fret:l2_9slice`：`[36,36,36,36]`；`l2_corner`/`l2_edge` 无切片。
- `glyph_card_frames_v1`：默认 `[20,20,20,30]`；预设列表（`[w,h,left,top,right,bottom]`）：
  - 106×106：`[20,20,20,30]`
  - 128×144：`[20,20,20,30]`（按基准九宫拉伸）
  - 84×106：`[16,16,20,26]`（适配双字 24px 内容盒）
- 默认锚点为 `[0,0]`（布局底板/控件以左上角定位）；字形、标题、阵法、图标族、受伤标记、倒计时、图标按钮底座、头像框使用 `[0.5,0.5]`。
- 图标 1×/2× 通过 `scale` 保留逻辑尺寸：操作/原因/碎片/空态为 48/64 逻辑，装备/科技为 40 逻辑；科技档位角标逻辑 48×16，`144×48` 位图 `scale=3`。
- `comp_dex_cell` 设计逻辑尺寸 231.33×308.44，位图向上取整为 232×309；manifest 的 `logical` 保留 2 位小数，不丢设计口径。
- `nav_global_v1.1.svg` 实际 750×130（清单备注整栏 110 + 顶部预留 20），未裁剪，按源尺寸 750×130 入 manifest 并在逐条备注说明。
- `comp_battle_banner_queue3.svg` 实际 718×246（清单备注 718×232），`comp_slot_card` 实际 232×144/132、750×132（清单备注 130 高），均按设计源尺寸保留，未擅自缩放/裁切，并在逐条备注说明。

### 2.2 未纳入运行包的项目及原因

- 46 条清单中的 **81 个仅设计侧源文件**（不打包）：`glyph_business_12` 的 12 张白字 SVG + 1 份 CSV、`title_home_brand` SVG、`form_diagram_3` 3 张 SVG + 坐标 CSV、`focus_selection_states` 规范 SVG、62 个图标 SVG 源。它们保留在设计侧，哈希记录在 `ui-v13-conversion-manifest.json`，运行包只带 PNG/令牌 JSON。
- 设计包中 **v1.0 IMG-07 只读旧图标 21 个**（7 个 `icons/icon_*_v1.svg` + 14 个 `icons/png/{48,96}/icon_*_v1_*.png`）不在 46 条内，排除出运行包；不删除、不覆盖。
- `preview/`、`evidence/`、`scripts/`、根目录 README/交付对照/自检记录/ZIP 等均为设计侧留档，不进入游戏包。
- `ico_equip_ui_extra` 仅 6 件有图；清单中的第 11/12 件缺名占位未编造、未出图。

## 3. 转换与校验实现

### 3.1 脚本

- `scripts/ui-v13-spec.mjs`：46 条清单的源文件 glob、运行形态、分组、锚点、切片/预设、用途页面；U2 卡框附录单列。脚本强制每个资产的匹配文件数与 CSV `文件数` 一致、字节合计一致，总计必须为 419 文件 / 976,772 B。
- `scripts/sync-ui-assets.mjs`：
  - 读取设计侧 `art_design/vector_assets/evidence/manifest_v1.3.json` 逐个核验源文件 SHA-256/字节/尺寸；核验清单 CSV 与盘点文件哈希。
  - 在有写权限的模式下调用本机 headless Microsoft Edge/Chromium（本次版本 `159.0.4402.78`，`--force-device-scale-factor=1`、sRGB、透明背景）将 SVG 渲染为透明 RGBA PNG。
  - 统一移除 SVG 的 `<text>` 元素，保证文字/数值由宿主渲染；路径转曲字形（业务字形、标题、科技档位角标、头像占位等）不依赖字体、保留完整。
  - 以 1024 宽、2px 间距的确定性货架打包；每类到独立命名空间 `ui_v13_<bucket>_<n>`，通过 `scripts/ui-png-quantize.mjs`（仅 Node 内置 `zlib`）转为 8-bit 索引 PNG（color type 3，alpha tRNS）；最多 256 色，每图集保留前 24 个最高频不透明填充色不变，其余用 median-cut + 8 轮 Lloyd 预乘 RGBA 空间细化。
  - `--check` 模式不启动浏览器，只读取已提交产物与证据，核对图集尺寸/索引色类型/哈希、令牌 JSON、manifest 与源盘点统计；`npm run assets:check` 已验证。
- `scripts/sync-assets.mjs`：保留仓库内旧 `battle_v01`/`ui_v01` 图集字节并校验；调用 UI 同步，合并 `assets/art/manifest.json`、写入 `config/resources.json` 与 `src/assets/generated-manifest.ts`。`assets/art/manifest.json` 为打包配置预算采用紧凑 JSON（证据/映射文件保留可读格式）。

### 3.2 运行时接入

- `src/assets/types.ts`：新增 `UiVariantTuple` / `UiAssetTuple` / `ArtUiMeta` / `UiSpriteFrame` / `UiAssetFrame`，`ResourceEntry.preload?: boolean`。
- `src/assets/manifest.ts`：
  - `validateResourceManifest()` 新增 UI 图集索引、资源引用、变体 key、rect 边界、缩放、逻辑尺寸、锚点、切片（L+R < 位图宽、T+B < 位图高）与 token JSON 引用校验。
  - `createResourceCatalog()` 新增 `getUiAsset(id)`、`getUiSprite("assetId:variantKey")`、`getUiSprites(assetId?)`；`getAtlas(name)` 也可解析 UI v1.3 图集（由 `entries` 的字节/SHA 合成元数据）。
  - 运行时 UI 元数据用图集索引而非重复字符串，以保持 `game.js` 在既有 1,500,000 B 代码预算内（不调整门禁）。
- `src/assets/loader.ts`：`loadAll()` 跳过 `preload:false` 条目，`summary.total` 只统计实际预载条目；显式 `load(id)` 仍可加载 UI 图集和令牌。
- `src/platform/local/resources.ts`、`src/platform/douyin/resources.ts` 接口未破坏原有契约；新增测试覆盖两宿主加载 UI 图集成功、抖音失败回调、`load_failed` 隔离且旧 `battle` 图集仍可加载。

## 4. 验证结果（2026-12-29 实际执行）

| 命令 | 结果 |
|---|---|
| `npm run assets:sync` | **PASS**：`75 resources, 1911666 bytes, audio 975348 bytes`；重复运行后 34 个生成/证据文件 SHA-256 完全一致（`REPEATABILITY_PASS`） |
| `npm run assets:check` | **PASS**：`assets:check PASS (75 resources, 1911666 bytes, audio 975348 bytes)` |
| `npm run typecheck` | **PASS** |
| `npm test` | **PASS**：654 tests，654 pass，0 fail |
| `npm run build:douyin` | **PASS**：107 files，3,617,012 B，sha256 `a2c07ae4e9585f7058e3ceee4cf276a908083cd65d6db7ca8d8496c4053c5365` |
| `npm run package:check` | **PASS**：107 files，3,617,012 B，同上 sha256；无 violations |
| `npm run config:build` | 未运行：未触及 `config/csv`、`config/resources.json` 输入或配置管线；`config/resources.json` 由 `assets:sync` 生成并由 `package:check` 验证 |

包体（`dist/meta/package-report.json`）：

| 分类 | 实际 | 预算 | 余量 |
|---|---:|---:|---:|
| code | 1,496,475 B | 1,500,000 B | 3,525 B |
| config | 278,532 B | 300,000 B | 21,468 B |
| image | 866,657 B | 1,500,000 B | 633,343 B |
| audio | 975,348 B | 1,024,000 B | 48,652 B |
| 首包合计 | 3,617,012 B | 4,194,304 B | 577,292 B |

其中 UI v1.3 位图仅 517,975 B；旧图集/旧图片 348,682 B 保持不变。

## 5. 未验证 / 剩余风险

- **未验证**：真机（抖音 Android/iOS、低端机）上的 `tt.createImage` 加载、内存峰值、首帧耗时、触摸/缩放下的图集采样与索引色视觉表现；本机只验证了逻辑/宿主替身与本地图集预览。
- **未验证**：阶段 2 页面接入后的最终对比度/大字/高对比/减少动效/安全区/点击热区与全页面截图；本单不修改页面，页面仍使用旧绘制。
- **已知取舍**：为守包体门禁，UI 图集使用 8-bit 索引色（每图集最多 256 色）而非真彩 PNG；每图集保留前 24 个最高频不透明填充色不变，视觉抽查见 `ui-v13-atlas-preview.png`，但未对每个组件在真机上做逐像素差异验收。若后续需零色差可改为真彩 PNG，但会显著增加 image 字节（实测约 1.70 MB），需另行确认包体预算。
- **重跑环境**：`assets:sync` 写模式需要本机 Microsoft Edge/Chromium（可用 `ZZDJS_EDGE_PATH` 指定）以复现 SVG 光栅化；`assets:check` 不需要浏览器，可在 CI 中验证已提交图集与证据。
- **并行工作区**：开始时工作区已有其他任务的未提交改动。本提交只纳入本任务文件及共享生成清单；其中 `config/resources.json` 的 `audioManifestSha256` 与 `src/assets/generated-manifest.ts` 的音频触发文案 2 处既有同步差异为保持 `assets:check` 与当前设计音频基线一致而保留并随提交落地；其余并行改动未纳入、未覆盖。以上构建/测试命令在共享工作区执行（含其他并行改动），本任务独立提交不包含其余并行代码。

## 6. 回滚方式

- 阶段 2 尚未应用 UI 资源，当前页面视觉与旧图集不受影响；回滚只需回退本次提交即可。
- 若需手工回退：删除 `assets/art/ui-v13/`、`evidence/jykj176/`、`scripts/sync-ui-assets.mjs`、`scripts/ui-png-quantize.mjs`、`scripts/ui-v13-spec.mjs`，恢复 `assets/art/manifest.json`、`config/resources.json`、`src/assets/generated-manifest.ts` 及 `src/assets/*` 改动；`assets/art/atlas/{battle_v01,ui_v01}.png` 与设计侧 `vector_assets/` 原文件从未被改写。