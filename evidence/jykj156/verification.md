# JYKJ-156 阵型 v2.1.6 同步验证记录

日期：2026-12-27

## 配置与数据

- 设计表：`sys_design/字战三国_数据表_v2.0.xlsx`（formation 相关表对齐 v2.1.6 导出；保留 G-02/G-03 既有表内容）
- `configVersion`：2.1.4
- `contentDigest`：`88684c976d598b0996f167206cbc55d185d2a5600224ce759a2c1865e411aabd`
- 配置产物：53 个
- `formations`：15 行；`formation_slots`：82 行（15 将位 + 67 具体兵种槽）
- small 6 个（3–4 槽，maintain=0）；large 9 个（5–8 槽，maintain=4；含疾风 8、八卦/赤壁 7）

## 已执行命令与结果

- `npm.cmd run config:build` → PASS（config_version 2.1.4，53 artifacts，sha256 `88684c976d598b0996f167206cbc55d185d2a5600224ce759a2c1865e411aabd`）
- `npm.cmd run config:check` → PASS（同上）
- `npm.cmd run typecheck` → PASS
- `npm.cmd test` → 617/617 PASS
- `node scripts/f21-regression.mjs` → F-21 regression: 30/30 PASS (config 2.1.4)
- `npm.cmd run build:douyin` → PASS（dist/douyin/game.js 1.4mb）
- `npm.cmd run package:check` → PASS（81 files，3050693 bytes，sha256 `44a09b2006a3784494e280df5b5206ce917bc58f6e4916acecf28eb1e8bedcfb`）

## UI / 回放证据

- `evidence/jykj156/formation-ui-layouts.json`：15 阵 OVL-07 弹窗布局汇总；82 槽、small 6 / large 9；`allAnchoredBottom=true`（底锚定不占屏幕中央）、`allCellsInsideHexArea=true`（六边格不侵入阵名/标题行）、`allWithinCanvas=true`，`allCellsWithinCard=true`（含 8 槽疾风阵）。
- `tests/formation.test.mjs`：新增 15 阵/82 槽与大小阵分类断言、8 槽疾风与 7 槽八卦/赤壁成阵/维持/散阵回归、全 15 阵部署锚点校验。
- `tests/replay-integration.test.mjs`：新配置下 AI/玩家兵种池快照回放一致；`fixtures/replay/golden-replay.json` 已重绑 configVersion/digest 并重算 inputDigest `862cdaf07cb9eecca845bf2db2f3bddba10435de3e283c6601574a3d3f61961f`。

## 未验证项

- 抖音开发者工具与真机触控、字体渲染、胶囊/安全区实际观感未验证。
- 30 seeds 新阵型平衡采集未重跑（本单以定向回归与 F-21 30/30 归因为证）；8 槽阵成阵率/粮食压力待后续验收采集。
- 未修改设计表槽位内容；仅同步配置生成物、代码规则/UI/AI/回放夹具/测试与文档。
