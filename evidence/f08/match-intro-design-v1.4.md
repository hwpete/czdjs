# F-08 修订补充：美术 / 视角 / 用户体验优化（v1.4）

- 日期：2026-12-25
- 来源：HuangWei 评论 `01a2ab51-888b-705b-bc8c-0bf7d2403622`：「按照你的建议进行修改（需要保留匹配成功页面）」
- 基线：`evidence/f08/match-intro-design-v1.2.md`（纸墨入场/同底交接/后台/音频）与 `v1.3.md`（保留匹配成功界面）；本补充只改美术、镜头节奏与交互语义，**性能预算、同底交接、后台恢复、音频预加载与玩法/存档/随机口径不变**。
- 注：性能相关建议（真机基线、离屏缓存、低端自动降级等）按 HuangWei「不是性能方面」的澄清未纳入本单。

## 1. 视角 / 构图

1. 推镜起点 `200→320ms`（100% 全景多留 120ms），终点 `1760→1500ms`；1500–1760ms 镜头定格在 `computePrepEntryFocusCamera`（= 首轮备战相机），不再出现「纸卡/印章退场后镜头仍在轻推」的空镜。
2. 核对备战抽屉遮挡：顶部抽屉落在 `topStart..fieldRect.y`（约 88–176），底部抽屉落在 `farmRect.y` 及以下（≥894），地图视口 `176–894` 不被抽屉覆盖，因此**终点保留我方出兵口聚焦**，不改 `computePrepEntryFocusCamera`。
3. 层次：纸卡/朱印增加轻投影（`bg/overlay` 22–25%，偏移 4/5px）；纸卡保留纸边与阵营色条。

## 2. 美术

4. 朱印去按钮化：`sealRect` 340×104 → **380×116**（x=185, y=477，默认字体 48），去掉内侧 0.55 描边，外描边由 `decor/gold` 改为 `enemy/red`；增加 4 处纸色印泥缺角（静态纹理，无新资源/无新依赖）。
5. 去重复信息（方案 A，保留匹配成功页）：成功界面改为轻量版 —— 顶栏「对局匹配」+ 面板「匹配成功」/「✓ 双方已就绪」/ 我方「我」与对手「敌」头像 + VS +「进入战斗」按钮 + 倒计时；**不再画双方阵容行、不再画跳过提示**；完整双方阵容只在纸墨对阵牌展示。成功界面隐藏测试（`MATCH_SUCCESS_HINT`、`MATCH_READY_TEXT`、成员名、`AI` 字样不出现）。
6. 墨晕：由 `bg/overlay #182B31` 冷色平铺改为暖墨 `line/strong`（默认 `#8A7355` / 高对比 `#4A3A28`），中心峰值 α=0.16，四周 64px 边缘带按 1.75× 叠加形成渐晕；保持无 `clip`（总 clip 仍为 1）。
7. 口径与小字：对手头像由 `AI` 改为 `敌`；纸卡成员最多显示 5 个（按实际人数等分槽位，不再按 `max(3,len)` 错位），超过 5 个在右侧显示 `其余 N 人`；成员名字排版保持自适应。
8. 大字/高对比：新增渲染帧 `frame-large-contrast.svg` 与预算检查（不新增布局分支）。

## 3. 用户体验

9. 匹配成功界面（`successScreenMs` 内）只认「进入战斗」按钮命中（`hitTestMatch` success 返回 `enter-battle`，其他区域为 `null` 且吞掉）；点击其他区域不再跳过成功界面；返回键仍吞掉。
10. 跳过提示只在纸墨入场层显示；成功界面不再出现「点击「进入战斗」立即进入 · 不点则自动进入」，避免两段提示文字在 200ms 交叉揭示时重叠。
11. 跳过反馈：入场阶段任意点击触发 `MATCH_INTRO_SKIP_OUT_MS=160`（reduced `80`）短退场 —— 纸卡/朱印/墨晕/跳过提示按 `skipProgress` 淡出、轻移 ±16px，镜头在退场期缓动收拢到备战终点相机；退场完成后才 `emitEnterBattle("tap")`；跳过发生在 420/160ms 落印点之前时不播 `battle_start`；跳过未完成前自动进入不抢先触发。`resolveMatchIntroTimeline` 新增可选第 4 参数 `{ skipProgress }`，不破坏既有调用。
12. 可读段：退场起点 `1500→1560ms`，印章退场 160ms、纸卡/墨晕/跳过提示退场 180ms，1740–1760ms 保持静帧；纸卡+印章可读区间 640–1560ms（约 920ms），总时长仍 2000/600ms、自动进入仍 1760/540ms、落印音效仍 420/160ms。
13. `reduced_effects`：保持无位移/无缩放/无推镜的 600ms 静态终点路径；跳过走 80ms 纯淡出。

## 4. 验收与证据

- 自动化：`tests/match-intro.test.mjs`（8 项）、`tests/matchmaking.test.mjs`（14 项）、`tests/motion.test.mjs`（11 项）等全量 `npm.cmd test` 576/576 通过；新增断言覆盖：新印章几何、暖墨+渐晕、推镜 1500ms 到位并定格、跳过短退场相机收拢与淡出、超 5 人「其余 N 人」、成功界面轻量文案且无阵容/提示、成功界面仅按钮可进入、入场跳过延迟进入且不补播放落印音效。
- 渲染证据：`node ./scripts/render-match-intro-evidence.mjs` → 10/10 检查、16/16 帧预算通过；新增 `evidence/f08/intro/frame-large-contrast.svg`、`frame-skip-mid.svg`；`frame-success-screen.svg` 更新为轻量版；`render-summary.json` 重新生成。
- 门禁：`typecheck`、`npm test`、`build:douyin`、`package:check`、`node ./scripts/render-f08-evidence.mjs` 全部通过（实际数字见 `verification.md` 第九节）。
- 真机未验证：实际观感、1500ms 推镜定格手感、跳过 160ms 反馈、朱印投影/缺角与暖墨渐晕真机色感、`large_text`+`high_contrast` 真机排版、Android 中端机帧率/纯地图帧 >8ms、iOS 走查；`evidence/f08/intro/device-profile.json` 待回填。
