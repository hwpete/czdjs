# B-11 备战页动作与字牌交互（SCR-05 子单）— 验证记录

- 日期：2026-12-19
- 执行人：小程序开发工程师
- 任务：JYKJ-71（B-11，父任务 JYKJ-44 / CZDJS-0008）
- 环境：Windows / Node `v24.22.3` / npm `11.19.1` / TypeScript `5.9.3` / esbuild `0.25.12` / 配置版本 `2.0.0`
- 设计基线：
  - `E:\codexProject\zzdjs_design\ui_design\字战三国_UI设计规格_v0.1.md`（R14/R23、§5.6、§6.2）
  - `E:\codexProject\zzdjs_design\ui_design\字战三国_UI状态表_v0.1.csv`（SCR-05 P02–P06、P17–P25）
  - `E:\codexProject\zzdjs_design\sys_design\字战三国_游戏系统设计_v2.0.md`（§3.6、§6.6）
  - `E:\codexProject\zzdjs_design\sys_design\字战三国_验收用例_v2.0.md`（TC-BAR-03/04/06/07/08/13）

## 结论

B-11 已在 B-10 页面骨架上接入真实备战动作事务（复用 `src/core/barracks`），实现征兵 4 金、单击兵种字/已集成武将/农字（0 金）、未集成武将缺字提示与选中、长按 400ms 换字 4 金（松手扣费、240ms 出新字、取消/移出/失败不扣资源）、自动合成不扣金、缺金/粮不足/兵营满/屯田位满原因条与气泡、锁定后只读不可撤销。

**口径说明**：任务描述中的旧措辞「长按 400ms 出战/召将/招农、卡面置换按钮」与 R14/U48/TC-BAR-13 及 B-10 已落地页面冲突；按当前设计基线与父任务口径实现为：**单击 = 出战/招农/缺字提示，长按 400ms = 换字（置换）**，牌面无独立置换按钮/刷新角标（U48 已驳回正式按钮+确认方案）。

本地自测全部通过；**未验证项**：抖音开发者工具/真机触控时序与帧率、真实音效/振动触发、C-09 回合状态机倒计时驱动与 AI 对手公开流程（由 C-09/E-09 承接）。

## 交付范围

新增：

- `src/view/pages/prep-actions.ts`：`createPrepSession`（C-04 资源状态/随机流/动作事务/场景映射/操作历史）、`createPrepActionsPage` / `openPrepActionsPage`（指针手势状态机、规则弹层、翻页、锁定、返回与状态探针）
- `tests/prep-actions.test.mjs`（15 项）
- `scripts/render-b11-evidence.mjs`
- `evidence/b11/ui/B11-R01..R11.svg`、`*.json`、`*.png`、`render-summary.json`
- `evidence/b11/verification.md`（本文件）

修改：

- `src/view/pages/index.ts`：导出 B-11 模块
- `src/view/pages/README.md`：追加 B-11 模块/口径/用法/验证
- `package.json`：`test:unit` 加入 `tests/prep-actions.test.mjs`

未修改：`src/view/pages/prep.ts`（保持 B-10 展示层与既有 17 项测试）、`src/core/barracks/*`、`src/main.ts`、`config/*`、`src/platform/*`、`dist/*`（构建会重新生成 `dist`）。

## 验证命令与实际结果

| 命令 | 退出码 | 实际结果 | 原始输出/证据 |
|---|---:|---|---|
| `npm.cmd run typecheck` | 0 | 通过，无类型错误 | 终端 |
| `node --test tests/prep-actions.test.mjs` | 0 | tests 15, pass 15, fail 0 | 终端 |
| `npm.cmd test` | 0 | tests 281, pass 281, fail 0 | 终端 |
| `npm.cmd run config:check` | 0 | PASS，config_version 2.0.0，35 artifacts，content sha256 `081e6372685e3df0c370115b27d16e19781e86efb3d2ef0e68c3c69ebfcc407c` | 终端 |
| `npm.cmd run assets:check` | 0 | PASS，49 resources, 1368520 bytes, audio 975348 bytes | 终端 |
| `npm.cmd run test:map` | 0 | PASS，244 rows: 113 TC + 131 UI-AC | 终端 |
| `npm.cmd run build:douyin` | 0 | PASS，72 files, 1554227 bytes, package sha256 `8554939b53af54db6569baccbba221d46e594f359d95f1fc9cb48e51a2e1a901` | `dist/douyin/game.js`、`dist/meta/build-meta.json` |
| `npm.cmd run package:check` | 0 | PASS，72 files, 1554227 bytes，同一 sha256 | `dist/meta/package-report.json` |
| `node scripts/render-b11-evidence.mjs` | 0 | 生成 11 个 SVG + 11 个状态 JSON + `render-summary.json`，11/11 checks 通过 | `evidence/b11/ui/*` |
| Edge 无头截图（11 个 SVG） | 0 | 11 张 750×1334 PNG | `evidence/b11/ui/B11-R01..R11.png` |

## 验收用例映射（tests/prep-actions.test.mjs）

| 用例 | 测试覆盖 | 实际结果 |
|---|---|---|
| TC-BAR-03 征兵 4 金/满营不扣金 | 空槽抽牌扣 4 金、入空槽、「新」1.2s；满 12 格失败不扣金且随机流调用 0 次；缺金失败不扣金且流 0 次 | 通过 |
| TC-BAR-04 兵种字出战 | 单击兵种字 0 金，占粮 1，槽位变空，产生己方 token | 通过 |
| TC-BAR-06 农字/姓名 | 农字单击 0 金占田位；屯田位满失败保留牌/金；姓名第一字提示缺字，第二字自动合成 | 通过 |
| TC-BAR-07 单张置换 | 长按进入换字中不扣金；松手扣 4 金可抽回同字；空槽不可置换；缺金不扣金 | 通过 |
| TC-BAR-08 失败不误扣 | 缺金/满营/粮不足/田位满均提示原因且不扣字/金、不消耗抽样；粮不足只拦出战不拦征兵 | 通过 |
| TC-BAR-13 兵牌交互 R14 | 单击出战/招农/缺字提示；未集成置灰 38% + 缺X a/b；长按 400ms 换字；第二字自动合成不扣金；空槽不可换字；占领 1/2 | 通过 |
| 验收/出口（子单） | 单点/长按/取消/失败原因条/资源不误扣/400ms 分界（399ms 单击 vs 400ms 长按）/锁定不可撤销/操作历史 | 通过 |

## 状态帧映射（evidence/b11/ui）

| 文件 | 构造动作 | 验证点 |
|---|---|---|
| `B11-R01` | 空兵营征兵抽「刀」 | 金 58→54、「新」角标、成功原因条 |
| `B11-R02` | 12 格全满后征兵 | 「兵营已满：无空槽，不扣金」，金保持 58 |
| `B11-R03` | 金 2 时征兵 | 金红显「还差 2 金」、征兵禁用文案、原因条 |
| `B11-R04` | 单击「刀」出战 | 槽位立即空、粮 1/24、战场 token、金不变 |
| `B11-R05` | 持「关」抽到「羽」 | 自动合成「关羽」、「已合成」+「可出战」红框内、仅扣 4 金 |
| `B11-R06` | 单击未集成「关」 | 选中、缺羽 1/2 提示、资源不变 |
| `B11-R07` | 粮占满 24/24 单击「刀」 | 牌面「粮不足」、需/余/缺/占用原因条、资源不变 |
| `B11-R08` | 长按 400ms 进入换字中 | 「换字中」浮起状态、提示「松手扣 4 金」、金仍 58 |
| `B11-R09` | 松手提交后 240ms | 金 58→54、新字「弓」+「新」角标、成功原因条 |
| `B11-R10` | 4 田位全占后单击「农」 | 「屯田位已满，无法招农」、金 58、牌保留 |
| `B11-R11` | 锁定后继续操作 | 只读遮罩、倒计时「—」、后续操作全部拒绝且资源不变 |

## 已知差异与未验证项

- 设计状态表与 R14 规定「取消/移出/失败不扣金」；本实现采用**松手确认时才扣金**，因此失败路径从未产生扣金/退款，P22 文案以失败原因条展示，不出现「退回 4 金」瞬时帧。
- 敌方 token/墙体在 B-11 默认使用占位墙血与可注入的 `enemyTokens`；真实 AI/战斗数据由 C-08/C-09/C-11 提供。
- `src/main.ts` 尚未挂载 B-11 页面，运行入口仍由后续阶段总装替换。
- 抖音真机触控/帧率/音频、真机字体渲染与 E-09 性能验收未执行（缺真机与开发者工具环境）；本地 Canvas→SVG→Edge PNG 仅为静态渲染证据。
- 姓名 `dimGlyph` 仅渲染缺失字；诸葛亮三字配方在持 1/3 或 2/3 时显示 `缺<剩余字> n/3`，配置数据已验证，但真实随机对局的长链概率表现未做多局抽样（C-09/C-11 回归承接）。
