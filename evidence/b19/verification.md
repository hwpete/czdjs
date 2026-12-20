# B-19 战斗地图无极缩放与进战斗视角优化 — 验证记录

- 日期：2026-12-20
- 执行人：小程序开发工程师
- 需求：JYKJ-90（B-19，父单 JYKJ-44 / CZDJS-0008）
- 决策记录：
  - HuangWei `01a29264-d7d2-7b58-8084-686effaa22ce`：1 接受 40%–300% 相对缩放；2 接受进战斗镜头；3 保持当前视角；4 接受按钮 ×1.25。
  - HuangWei `01a2934d-4c04-71fd-8fdf-4f682c8e8ede`：1 只保留手势缩放，去掉按钮缩放；2 放大时地图覆盖设置等，范围超过战斗显示窗口。
  - HuangWei `01a29357-4ccb-77ac-9e08-983aeb4d4536`：1 城墙血条固定在战斗窗口上下侧；2 进入战斗页面显示 3 秒场景，视角由完整地图慢慢放大，不立即开始战斗。
  - HuangWei `01a29362-e781-7bb4-b0c4-d8b1a8a7a2d1`：1 第一次加载进入战斗时显示场景；2 放大到 200%，视角中心在我方出兵口。
  - HuangWei `01a2936b-b63d-7426-ac9e-942bcfb48d8b`：首次指匹配成功后进入战斗页的时机，镜头需由 100% 慢慢放大到 200%。
  - HuangWei `01a293b1-7bab-7005-8ce1-0c8a7044312a`：不要显示【进入战斗】，不要显示时间；检查 3 秒是否合理。
  - HuangWei `01a293b5-72e5-7b7b-9dce-09267ce82979`：镜头在匹配成功页当场播放；规则按钮放到设置按钮右侧；征兵按钮文字改为「征兵」，下面有「4金币」提示。
  - HuangWei `01a293bf-8a65-7929-b7b7-acb0a90dba2a`：规则按钮样式与设置一致；征兵按钮和锁定回合按钮布局调整。

## 实现范围

- `src/core/battle/index.ts`：`BATTLE_ZOOM_MIN=0.4`、`MAX=3`、`BATTLE_ZOOM_DEFAULT=2`（200%）；移除开场相关旧常量。
- `src/core/matchmaking/index.ts`：`MATCH_AUTO_ENTER_MS` 2000 → **1500**，同时作为匹配成功页镜头时长与自动进入时间。
- `src/view/pages/match.ts`：成功页改为当场播放战场地图镜头（`drawBattleMapCamera` + `computeBattleMapEntryCamera`，100% 完整地图 → 200% 聚焦我方出兵口，smoothstep）；不渲染「进入战斗」按钮、倒计时/时间、匹配成功提示与阵容文案；成功页点击不再提前进入，镜头结束后自动进入。保留顶栏返回/标题。
- `src/view/pages/battle.ts`：移除战斗页开场冻结/动画逻辑与 `introActive`；战斗页默认直接以 200% 我方出兵口视角开战（首回合与后续回合一致）；导出匹配成功页使用的镜头计算与地图绘制函数。保留双指捏合缩放、城墙血条固定在 `fieldRect` 上下侧、地图裁剪与平移边界、相机命中/详情锚点。
- `src/core/match/index.ts`、`src/game/runtime.ts`：移除 `battleIntroMs` / `battleIntroPending` / `firstEntry` / `introMs` 旧的开场顺延逻辑，战斗阶段恢复 130 tick / 13s 确定性时序。
- `src/view/pages/prep.ts`：顶栏规则按钮位于设置右侧（`settingsRect.x=184`，`rulesButton.x=272`，88×88），改为与设置相同的 `icon` 样式（48px 视觉、单字「规」），状态胶囊按 `topLeftEnd=rulesButton.right` 避让；操作行只剩征兵与锁定两按钮，等宽平分（355×88，8px 间距，左右与 `actionsRect` 对齐）。征兵按钮 `label="征兵"`、`sublabel="4金币"`（金币不足时 `4金币 · 还差 X 金`，禁用色）。
- `src/view/pages/tutorial.ts`：征兵按钮同步为「征兵」+「4金币」。
- `src/app/input-dispatcher.ts`：多指并发输入支持。
- `tests/battle.test.mjs`、`tests/matchmaking.test.mjs`、`tests/prep.test.mjs`、`tests/tutorial.test.mjs`、`tests/match.test.mjs`、`tests/app-shell.test.mjs`：同步更新与新增断言。

## 3 秒合理性检查

- 匹配成功页已无文案/倒计时反馈，3 秒纯镜头推进会延迟自动进入且体感偏长。
- 已改为 **1500ms** smoothstep（100%→200% 聚焦出兵口），自动进入与镜头结束对齐；如需 2s/3s 改 `MATCH_AUTO_ENTER_MS` 即可。

## 自动化覆盖点

- 匹配成功页渲染：无 `进入战斗`、无 `2s`/时间、无匹配成功提示、无阵容/VS 文案；存在地图 `arc` 绘制；成功页点击 `actionRect` 不再提前进入；满 1500ms 自动进入一次。
- 镜头计算：progress 0 时 zoom=1/pan=0；progress 1 时 zoom=2 且我方出兵口精确落在视口中心（<1e-6）；中间值连续。
- 战斗页：首回合与后续回合进入即为 200% 出兵口视角，立即从 tick 1 推进；城墙血条位于 `fieldRect` 上下内边距 8px；捏合连续缩放（2→1.37）、40%/300% 边界、锚点偏移 <1e-6、≤100% 禁止平移、松手不误触选择、命中与可见 token 一致；渲染裁剪 `clip` 矩形等于 `fieldRect` 且随后 `restore`；无缩放按钮。
- 备战页：规则按钮在设置右侧、与设置同 `icon` 样式（渲染文字颜色/字体一致）、状态胶囊/计时/胶囊避让不重叠；征兵与锁定按钮等宽、间距 8px、贴合操作行；征兵按钮文本「征兵」+ 副标题「4金币」；金币不足显示禁用色与「4金币 · 还差 2 金」；全状态帧基础按钮文案存在。
- 教学页：征兵按钮「征兵」+「4金币」。
- 既有匹配流程/备战动作/结算/LOD/退出确认/静态边界回归通过。

## 验证命令与实际结果

| 命令 | 退出码 | 实际结果 |
|---|---:|---|
| `npm.cmd run typecheck` | 0 | 通过，无类型错误 |
| `node --test tests/battle.test.mjs` | 0 | tests 10 / pass 10 / fail 0 |
| `node --test tests/matchmaking.test.mjs tests/prep.test.mjs tests/tutorial.test.mjs tests/match.test.mjs` | 0 | tests 55 / pass 55 / fail 0 |
| `npm.cmd test` | 0 | tests 471 / pass 471 / fail 0 |
| `npm.cmd run build:douyin` | 0 | PASS（72 files, 2,620,598 bytes, package sha256 `384a4ec038faa7ff017d97295ee0db9f7cf36a29c3aef5824daf4a85d0d19e8f`） |
| `npm.cmd run package:check` | 0 | PASS（72 files, 2,620,598 bytes，sha256 同上） |

## 未验证项与剩余风险

- **未验证**：抖音开发者工具与真机画面/触控/帧率、真实安全区/胶囊与横竖屏切换、100/120 token 真机压测；本次为 stub Canvas（记录绘制指令）+ 注入时钟的本地验证。
- **未实现**：桌面/开发者工具鼠标滚轮缩放（可选，当前平台输入层无滚轮事件）。
- 匹配成功页镜头在安全区内容区绘制地图（无文字/按钮/计时），顶栏仍保留返回与标题；若需要全屏无顶栏或跳过可再确认。
- 200% 聚焦我方出兵口时，地图下缘到视口下缘会有背景留白；如希望限制留白可再调整聚焦偏移。
- 改动尚未提交 Git。
