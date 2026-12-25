# 匹配入场慢速书卷感 + 去地图深色块 v0.6（2026-12-25）

- 来源：HuangWei 评论 `01a2ada7-b5be-7dc1-b3d8-b081e61871a7`：「匹配成功时的放大和抽出应该慢一些，有一种书卷打开的感觉，同时地图有一块深色的，应该去掉」
- 范围：仅调整匹配成功→首轮备战的入场节奏与地图遮罩；不改玩法/数值/计分/随机/存档/战斗逻辑。

## 变更

- **慢速书卷感**（`src/view/pages/match-intro.ts`、`src/core/matchmaking/index.ts`）：
  - 入场总时长 `MATCH_INTRO_TOTAL_MS` 2000→**2800ms**；自动交接 `MATCH_INTRO_AUTO_ENTER_MS` / `MATCH_AUTO_ENTER_MS` 1760→**2560ms**（reduced 仍 600ms，不受影响）。
  - 地图推镜：`300→2300ms`（约 2000ms，原 320→1500 约 1180ms），smoothstep 缓入缓出，放大更从容。
  - 备战上下内容抽出：`MATCH_INTRO_DOCKS_DELAY_MS` 760→**560ms**、`MATCH_INTRO_DOCKS_IN_MS` 420→**1250ms**（原 420ms 很快滑入）；去掉外层二次 ease，由 `computePrepDrawerOffsets` 自带的 ease-out 在 1250ms 内缓慢展开，形成「书卷慢慢摊开、上下内容延迟抽出」的节奏。
  - 落印保持 420–640ms；退场 `MATCH_INTRO_OUT_START_MS` 1560→**2360ms**（印章 160ms、纸卡/跳过 180ms，2540ms 后静帧），2560ms 同底交接备战。
- **去掉地图深色块**：删除入场层的墨晕/边缘渐晕矩形（原 `bg/overlay`/`line/strong` 以 0.16 + 边缘 0.28 覆盖地图视口形成一块深色），`MATCH_INTRO_WASH_MAX_ALPHA` 0.16→**0**，地图与纸底同亮度；保留印章投影与纸卡/印章本身。地图深色地形格（岩岸/山地）属地图美术，未改。
- 渲染证据：`scripts/render-match-intro-evidence.mjs`、`scripts/render-f08-evidence.mjs` 同步新时长/检查并重新生成 `evidence/f08/intro/*`；`tests/match-intro.test.mjs`、`tests/matchmaking.test.mjs`、`tests/motion.test.mjs` 更新断言（2800/2560、无 wash、抽屉延迟）。

## 验证（2026-12-25 本地 Windows / Node 24）

| 命令 | 退出码 | 实际结果 |
|---|---:|---|
| `npm.cmd run typecheck` | 0 | 通过 |
| `npm.cmd test` | 0 | tests 581 / pass 581 / fail 0 |
| `node ./scripts/render-match-intro-evidence.mjs` | 0 | 10/10 检查、16/16 帧预算通过 |
| `node ./scripts/render-f08-evidence.mjs` | 0 | 15/15 通过 |
| `npm.cmd run build:douyin` | 0 | PASS（72 files, 2,706,320 bytes, sha256 `fa49673a5d3db792b443502a811d36bb816ddae195ccb4ae3a3b883cd21b4b4d`） |
| `npm.cmd run package:check` | 0 | PASS（与构建一致） |

未验证：真机/开发者工具上的 2800ms 入场节奏与「书卷打开」手感、无墨晕后地图与纸底对比、与备战首帧衔接；另注：`MATCH_INTRO_TOTAL_MS` 变更使成功界面+入场总时长由约 3s 变为约 3.8s（reduced 不变），如觉得过长可再调。
