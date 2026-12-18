# E-07 随机源、随机流隔离与确定性回放底座 · 验证记录

日期：2026-12-18
范围：`src/core/rng/`、`src/core/replay/`、固定夹具与单测；不依赖平台或 Node 运行时模块。

## 冻结约定（xorshift32.v1 / replay schema v1）

- 算法：`xorshift32`，无符号 32 位状态，参数 13/17/5，初态必须为非零 uint32；`match_seed` 允许 `0..2^32-1`。
- 流名固定为 `player.draw`、`player.tech`、`ai.draw`、`ai.tech`、`drops`，互不共享状态。
- 子流派生：`fnv1a32("xorshift32.v1|stream|<matchSeed>|<streamName>") xor matchSeed -> mix32`，零值回退 `mix32(0x9e3779b9 xor matchSeed)`，再零回退 `0x6d2b79f5`。
- 加权采样：非空池先按 id 的 UTF-16 code unit 升序排序；权重为 `[0, 2^32-1]` 的安全整数，总权重 `1..2^32-1`；每次取 `nextUint32()`，跳过 0，`mapped = raw - 1`，`bucket = floor((2^32-1)/total)`，`limit = bucket*total`，`mapped >= limit` 拒绝重抽，`target = floor(mapped/bucket)` 落入累积权重区间；空池/零权重/非法参数在抽样前抛错，不消费随机数。
- 回放：必填 `matchSeed + configVersion + configDigest + simVersion + prngVersion`、`openingSnapshot`（mode/map/双方 lineup/equipment/initialGold/initialFood/12 格 barracks）与有序 `orders[]`（side/round/phase/tick/seq/confirmSeq?/action/payload?/timeoutLock/defaultChoice）；`seq` 严格递增、`round` 非递减、每方 `confirmSeq` 严格递增。
- 序列化：纯对象键按 code unit 排序、数组保序；仅接受 null/boolean/string/安全整数/数组/纯对象，拒绝浮点、非安全整数、undefined、Date/Map 等；SHA-256 为纯 TypeScript UTF-8 实现，已与 `node:crypto` 逐项比对。
- 摘要：`digestReplay` 对规范化回放取 SHA-256；`digestTick` 固定字段 `{tick,state,events,rng}`；`compareDigestSequences` 返回首个差异 tick/摘要/长度；`ReplayDigestRecorder` 记录严格递增 tick 摘要与终局摘要。

## 夹具与测试

- 参考向量：`fixtures/rng/reference-vectors.json`（matchSeed 0、1、12345、4294967295 的 5 条流种子及前 8 个输出；加权抽样参考序列与原始抽样次数）。
- 回放夹具：`fixtures/replay/golden-replay.json`（config_version 2.0.0 摘要绑定、输入摘要 `e82aaf66…e4071`）、`fixtures/replay/golden-trace.json`（tick 摘要与终局摘要）。
- 单测：`tests/rng.test.mjs`、`tests/replay.test.mjs`（参考向量、流隔离/克隆、拒绝采样、非法参数零消费、规范化序列化、版本不匹配四类错误、有序性校验、tick/终局摘要、平台无关静态检查）。

## 实测结果

```text
npm.cmd run typecheck   -> PASS
npm.cmd test            -> 33 tests, 33 pass, 0 fail
npm.cmd run config:check -> PASS (config_version 2.0.0, 35 artifacts)
npm.cmd run build:douyin -> PASS (23 files, 104114 bytes)
npm.cmd run package:check -> PASS (23 files, 104114 bytes)
```

## 未验证项与边界

- 未在抖音真机/开发者工具运行（E-07 为纯逻辑底座，当前构建入口 `src/main.ts` 未引入）；跨端一致性的真机部分归 E-09/TC-DET 验收。
- 首版 `xorshift32.v1` 与上述派生/消费顺序在 S0 冻结后不得静默变更；后续模拟/排序/消费点由 C-04/C-05/C-07/C-11 接入时必须沿用并补充各自夹具。
- 奖励回放字段按规格 P0-11 仍为可选后置，本单不实现奖励写盘。
