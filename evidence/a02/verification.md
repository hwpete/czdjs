# A-02 资源加载、图集、音频/振动降级与包体清单 — 验证记录

- 日期：2026-12-19
- 执行人：小程序开发工程师
- 任务：JYKJ-56（A-02），父任务 JYKJ-44「CZDJS-0008 拆字定江山编码」
- 环境：Windows / Node `v24.22.3` / npm `11.19.1` / TypeScript `5.9.3` / esbuild `0.25.12` / 配置版本 `2.0.0`
- 设计基线：`E:\codexProject\zzdjs_design`（art_design runtime 0.1、map_design zhexia_huizhen_v0.1、music_design audio v1.0，D-02/D-03 已收口）
- 依赖：D-02、D-03、A-01（均已 done）

## 结论

本地通过：已接入美术图集/精灵、折峡回阵地图层/地图 JSON 与 41 条运行音频，建立资源清单、摘要与字节校验、加载失败报错、音频/振动统一接口与静音降级占位，并核对包体预算。`typecheck`、`npm test`（96/96）、`assets:check`、`config:check`、`build:douyin`、`package:check` 全部通过。

证据边界：资源加载、失败注入、音频并发/降级、振动降级均由 Node + 本地替身/模拟宿主单测验证；**未在抖音开发者工具或真机加载图片/音频、未验证 `tt.createImage` 实际可用性、未验证 AAC 解码/循环/并发与振动真机表现**，见“未验证项”。

## 变更范围

新增：

- `assets/art/atlas/battle_v01.png`、`assets/art/atlas/ui_v01.png`、`assets/art/manifest.json`
- `assets/map/zhexia_huizhen_v0.1/zhexia_board.png`、`zhexia_terrain.png`、`zhexia_fortifications.png`、`zhexia_huizhen_v0.1.map.json`、`zhexia_art_manifest.json`
- `assets/audio/*.m4a`（41 条，主版本 `runtime/`；`masters/` 与 `runtime_compact/` 未入包）
- `scripts/sync-assets.mjs`：从设计目录同步并校验来源摘要，生成 `config/resources.json`（schemaVersion 2，49 条资源）与 `src/assets/generated-manifest.ts`；`--check` 只读比对
- `src/assets/types.ts`、`manifest.ts`、`loader.ts`、`audio.ts`、`vibration.ts`、`index.ts`、`README.md`
- `src/platform/douyin/resources.ts`：抖音图片宿主适配（API 缺失/抛错/无效返回/onerror 失败路径）
- `src/platform/local/resources.ts`：本地替身资源宿主（注册文件/图片、失败注入）
- `tests/resources.test.mjs`（9 项）
- `evidence/a02/verification.md`（本文件）

修改：

- `config/resources.json`：由空 `files`（schemaVersion 1）升级为 schemaVersion 2 资源清单（49 条：5 张图片、41 条音频、3 个配置/地图 JSON），含分类预算与来源摘要
- `esbuild.config.mjs`：构建时按资源清单校验字节/SHA-256 后复制到 `dist/douyin/assets/`；build-meta 增加 resources 分类摘要
- `scripts/check-package.mjs`：校验资源清单声明、字节/SHA-256、白名单外资源、分类预算与首包/总包预算；报告写入分类预算差额与资源明细
- `src/platform/douyin/runtime.ts`：新增 `DouyinImageLike` 与 `createImage?` 候选类型
- `package.json`：新增 `assets:sync`、`assets:check`；`test:unit` 纳入 `tests/resources.test.mjs`
- `README.md`：补充 A-02 说明

未修改：`src/main.ts`、`src/app/*`、`src/core/*`、`src/view/*`、`config/generated/*`、`config/runtime.json`、`config/csv/*`、其他子工单文件。改动未提交 Git（由父任务 JYKJ-44 收口时统一处理）。

## 验证命令

| 命令 | 退出码 | 实际结果 | 原始输出/附件 |
|---|---:|---|---|
| `npm.cmd run typecheck` | 0 | 通过，无类型错误 | 终端输出 |
| `node --test tests/resources.test.mjs` | 0 | tests 9, pass 9, fail 0 | 终端输出 |
| `npm.cmd test` | 0 | tests 96, pass 96, fail 0 | 终端输出 |
| `npm.cmd run assets:check` | 0 | PASS（49 resources, 1,368,520 bytes, audio 975,348 bytes） | 终端输出 |
| `npm.cmd run config:check` | 0 | PASS（config_version 2.0.0, 35 artifacts） | 终端输出 |
| `npm.cmd run build:douyin` | 0 | PASS（72 files, 1,569,109 bytes） | `dist/douyin/`、`dist/meta/build-meta.json` |
| `npm.cmd run package:check` | 0 | PASS（72 files, 1,569,109 bytes，sha256 `6e31c19527eeb6d0449a329175af904e2a32e563edb387dc4ef6019e2d9f30d9`） | `dist/meta/package-report.json` |

## 包体预算核对（`package:check` 实测）

| 类别 | 预算字节 | 实际字节 | 差额 | 结果 |
|---|---:|---:|---:|---|
| 代码（game.js） | 800,000 | 112,764 | +687,236 | 通过 |
| 配置（config/ 与清单/地图 JSON） | 200,000 | 132,315 | +67,685 | 通过 |
| 图片/图集 | 1,500,000 | 348,682 | +1,151,318 | 通过 |
| 音频（决策 A 专项预算） | 1,024,000 | 975,348 | +48,652 | 通过 |
| 合计（首包 4 MiB / 总包 20 MiB） | 4,194,304 | 1,569,109 | +2,625,195 | 通过 |

资源明细：49 条（5 图片：2 图集 + 3 地图层；41 音频；3 JSON/地图数据），所有条目均校验字节与 SHA-256；无白名单外文件。`dist/douyin/` 中不含 `src/`、`masters/`、`runtime_compact/`、`source/` 与 sourcemap。

## 验收映射

| 验收/出口 | 结果 | 测试 / 证据 |
|---|---|---|
| 接入 `art_design/runtime` 图集/精灵 | 通过 | `tests/resources.test.mjs`：清单与生成清单一致；`catalog.getAtlas("battle"/"ui")`、49 个精灵 rect 落在图集范围内、`unit_daodun_ally_24` 切片 `[700,172,48,48]`、logical `[24,24]`、anchor `[0.5,0.5]` |
| 接入 `map_design` 地图资源 | 通过（静态资源与元数据） | 地图 3 层 + JSON + art manifest 校验 D-02 冻结 SHA-256；`map.hexAlignment.cell00CenterPx=[56.0251,88.5]`、视口 720×960、160 条显式格、入口 `(9,27)`/`(10,2)` |
| 资源清单/摘要校验/缺失报错 | 通过（本地替身） | `createResourceLoader` 加载全部 49 条；缺失 ID 返回 `missing_resource`；错误字节长度返回 `size_mismatch`；摘要不符返回 `checksum_mismatch`；图片加载失败返回 `load_failed`；不抛异常 |
| 抖音适配器失败路径可测 | 通过（模拟宿主，真机未验证） | `createDouyinResourceHost`：`createImage` 缺失→`unavailable`；抛权限错→`no_permission`；返回 null→`failed`；`onerror`→`failed` 且带原文；`onload`→成功并带宽高。音频失败经 `createLocalPlatform.failNext("audio.createAudio")` 与 `emitAudioError` 验证 |
| 音频统一接口与降级占位 | 通过（本地替身） | BGM 首手势门禁 `locked`→`unlock()` 播放；music/sfx 独立开关；秒级/去重/单实例截断/多实例 `max_instances`/高优先级抢占；`onHide` 暂停全部+BGM，`onShow` 只恢复 BGM；`onError`/创建/播放失败→静音且一次性提示「音频加载失败，已静音」 |
| 振动统一接口与降级占位 | 通过（本地替身） | `lock/formation/hit` → `medium/heavy/light`；关闭后静默不调用；不可用/失败后静默降级且不重复调用，保留视觉路径 |
| 包体清单/检查通过 | 通过 | `assets:check`、`build:douyin`、`package:check`；分类预算与总预算见上表；`dist/meta/package-report.json` |
| 资源接入有证据 | 通过（本地） | `scripts/sync-assets.mjs --check` 对设计源逐文件 SHA-256/字节比对通过；`tests/resources.test.mjs` 9 项；本记录 |

音频接口口径来自 D-03 交付说明与 `audio_manifest.json`：music 开关控制 `bgm_*`/`stinger_*`，sfx 控制全部短音效；`result_stinger` 归 sfx；BGM 默认增益 0.8；首版无音量条（接口预留 0–100%）。资源字节/摘要与设计基线一致：art 图集 `battle_v01.png` 110,428 B、`ui_v01.png` 150,744 B；地图层 34,639 / 31,130 / 21,741 B；音频主版本 975,348 B（方案 A）。

## 未验证项与剩余风险

- **抖音真机/开发者工具未运行**：`tt.createImage` 候选接口是否可用、图片加载并发/内存、音频 AAC-LC（m4a）解码/循环/并发/打断恢复、振动 API 真机表现均为 `未验证（未在抖音真机或开发者工具运行）`；失败路径已由模拟宿主与本地替身覆盖。E-09/C-12 需真机核对并采集设备、版本、日志。
- **`tt.createImage` 官方支持情况 `待确认`**：本轮未重新核对抖音官方文档；适配器在 API 缺失时返回 `unavailable`，不阻断启动，但真机图片加载需在 C-12/E-09 确认或替换为宿主已核实接口。
- **UI 层接入未验证**：A-02 只提供统一接口与占位；首手势调用 `audio.unlock()`、设置页开关联动、B-01 加载失败页展示、C-12 生命周期/音频/振动接入由后续页面工单完成，当前 `src/main.ts` 仍为 B-00 组件画廊。
- **歌曲/音效听感**：D-03 已由 HuangWei 确认试听；A-02 未重新试听，未测量运行期总线混音响度。
- **配置类别余量**：当前配置 132,315 B / 200,000 B（余 67,685 B）；后续若把完整音频清单或更多 JSON 放入首包需复核预算，超限时按技术选型 §2/§10.2 裁剪或评估分包。
- **静态资源与设计目录同步**：`assets:check` 依赖 `E:\codexProject\zzdjs_design` 可读；CI/其他机器需通过 `ZZDJS_DESIGN_DIR` 指定设计目录，否则只能校验仓库内 `config/resources.json` 与 `assets/` 一致性（测试已做降级处理）。
- 改动尚未提交 Git，由父任务 JYKJ-44 收口后统一处理。

## 下一步与承接

- 交父任务 JYKJ-44 复核；本子工单完成后状态置 `in_review`，等待人类决策人验收。
- 后续：C-02 使用 `map:zhexia` 的 `map.data`/图层 ID；B-01 使用 `ResourceLoader` 缺失/失败结果做加载失败态；B-05/C-12 接 `AudioService`/`VibrationService` 与设置持久化；E-09 做真机图片/音频/振动与包体实测。
