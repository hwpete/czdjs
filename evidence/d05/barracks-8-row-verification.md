# D-05 兵营 8 格单行一页验证记录

- 日期：2026-12-24
- 决策人：HuangWei（评论「指定为一行8格」，JYKJ-96 后续）
- 范围：兵营由 12 格（每页 6 格 × 2 页，页码胶囊/横滑翻页）改为 **8 格单行一页（无翻页）**；经济、掉落、科技、存档字段保持不变。

## 1. 变更

- 数据表 `zzdjs_design/sys_design/字战三国_数据表_v2.0.xlsx` 与仓库副本 `sys_design/字战三国_数据表_v2.0.xlsx`（字节一致）：
  - `barracks.barracks_slots`、`barracks.barracks_area_slots`：12→8；`economy_params.barracks_slots` 同步为 8；修订记录追加 v2.0.2。
  - 新 SHA-256 = `4eb688e65193f4a5073c2e9458aaaa5f57dfc83dab31d6fcbe85536eba4d3dfa`。
- 配置管线：`config/schema.json` 的 `configVersion=2.0.2`、`source.sha256` 更新、`barracks_slots`/`barracks_area_slots` 固定值 12→8；`scripts/lib/config-pipeline.mjs` 重复参数一致性校验同步 8；`src/core/barracks/index.ts` 固定容量校验 12→8；`config:build` 重新生成配置产物。
  - `config_version = 2.0.2`
  - `contentDigest = e1dc9fdf520a7dd8a8e4e88a6569769eedd0a3da3e036ff30555fb3f6c6b057d`
  - `config/versions.json` 保留 `2.0.0`、`2.0.1` 绑定，新增 `2.0.2`。
- 回放/夹具：`src/core/replay/index.ts` opening snapshot 兵营长度校验 12→8；`fixtures/seed-registry.json`、`fixtures/stress/load-100-120.json`、`fixtures/replay/golden-replay.json` 绑定 2.0.2 与新摘要；golden replay 兵营数组改 8 格并重算 `inputDigest = f50ddf9f474245144106806333f10e5e74f448f6d9b29cfbb10074d5ac1a3f05`；`fixtures/bad-config/*.xlsx` 的兵营参数同步为 8（仅保留原目标故障）。
- 备战 UI（`src/view/pages/prep.ts`、`prep-actions.ts`、`index.ts`）：
  - 常量：`PREP_BARRACKS_CAPACITY=8`、`PREP_BARRACKS_PAGE_SIZE=8`、`PREP_BARRACKS_PAGE_COUNT=1`、`PREP_CARD_WIDTH=84`、`PREP_CARD_HEIGHT=106`、`PREP_CARD_GAP=6`、`PREP_CARD_HIT_WIDTH=88`。
  - 单行 8 格：卡片左到右紧排（压缩空槽），总宽 `8×84+7×6=714`，左右各 18px 边距。
  - 每格视觉 84×106；热区居中扩展为 88×106（相邻热区间隔 2px、不重叠，左右边界 16..734 均在屏内），满足 88px 最小触控热区。
  - 删除页码胶囊、翻页命中、横滑翻页与翻页后 200ms tap 抑制；`pageIndex` 恒为 0、`pageCount=1`，保留 `setPageIndex/getPageIndex` 兼容调用但始终归一为 0。
  - 双字武将（`dimGlyph`）字号按 84px 卡宽自适应缩小，避免溢出；其他字牌/状态文案保持原绘制逻辑。
- 文档同步：`zzdjs_design` 数据文档 D7/兵营参数行与 D-05 注记、游戏系统设计 §3.1/附录 A.1 与 D-05 注记、开发规格 §5.9/§8.10/口径记录、验收用例 `TC-BAR-01`/`TC-BAR-09`；UI 设计规格顶部 D-05 覆盖注记与 UI 状态表相关行；仓库副本 `sys_design` 数据文档/设计规格、README SHA、`src/core/barracks/README.md`、`src/view/pages/README.md`；`tests/case-map.csv` 重新生成。

## 2. 测试与门禁（本地）

| 命令 | 结果 |
|---|---|
| `npm run config:build` | PASS（config_version 2.0.2，35 artifacts，content sha256 `e1dc9fdf…057d`） |
| `npm run config:check` | PASS（2.0.2，35 artifacts，摘要一致；旧版本绑定保留） |
| `npm run typecheck` | PASS |
| `npm test` | PASS：522 tests / 522 pass / 0 fail |
| `npm run assets:check` | PASS（49 resources，1,368,025 bytes） |
| `npm run test:map` | PASS（244 rows：113 TC + 131 UI-AC） |
| `npm run build:douyin` | PASS：72 files，2,628,003 bytes，sha256 `f3e431b2…d7ae` |
| `npm run package:check` | PASS：72 files，2,628,003 bytes，sha256 与构建一致 |

测试重点：
- 兵营核心：固定 8 格、征兵满 8 格 `BARRACKS_FULL` 不扣金/不消耗随机、持字快照长度 8（`tests/barracks.test.mjs`）。
- 对局：首轮 8 空槽、满营失败、公开快照隐藏 AI 私有兵营、回放 opening snapshot 8 格（`tests/match.test.mjs`、`tests/replay-integration.test.mjs`）。
- 备战 UI：无 `layout.pager`、8 个 `cardRects`/`cardHitRects`、热区 88px 不重叠、页面恒为 1 页、横滑不翻页且不吞 tap、8 张满兵营全部可渲染不重叠、非空卡左对齐压缩点击映射（`tests/prep.test.mjs`、`tests/prep-actions.test.mjs`）。
- 配置管线：v2.0.2 版本绑定与 8 格固定值校验，坏夹具只报原目标违规（`tests/config-pipeline.test.mjs`、`tests/config-runtime.test.mjs`）。

## 3. 未验证项 / 风险

- **未验证**：真机/抖音开发者工具下 84px 窄卡片的字牌/角标/缺字文案实际可读性、相邻卡牌误触率、长按 400ms 换字手感、大字模式观感（留 E-09/T-01 真机验证）。
- **历史证据**：`evidence/b10`、`evidence/b11`、`evidence/b12` 既有页面截图/渲染帧及对应脚本中的旧 12 格/页码示例未重渲染，仍为 v2.0.1 历史快照；运行页面由配置与代码驱动为 8 格单行。UI 线框 HTML 亦为 R23 静态快照（已在 UI 规格顶部注明以 D-05 为准）。
- **容量边界**：三将姓名共 7 字同驻时仅余 1 格；若再滞留重复字/兵种字会更早触发满营，需出战/招农或 4 金置换（符合「8 格够用但有容量决策」的既定取舍）。
- **回滚**：`git revert` 本提交；旧 `config_version 2.0.1` 绑定与旧 xlsx 摘要仍保留在 `config/versions.json`/提交历史；存档结构未变。
