# F-03 界面体验修复验证记录

- 日期：2026-12-20
- 执行人：小程序开发工程师
- 任务：JYKJ-92（F-03，父任务 JYKJ-44 / CZDJS-0008）

## 范围与实现

1. **首页左列展开后点空白收起**
   - `src/view/pages/home.ts`：`hitTestHome` 未命中任何控件且无提示条时，若左列处于展开态则收起（`lastAction=rail-collapse`）；已有模式区、底栏、顶栏、左列菜单项、收起按钮命中路径保持不变。
   - 测试：`tests/home.test.mjs` 新增空白点击收起，以及左列入口/收起按钮/人机按钮仍生效断言。

2. **个人信息去掉「存档版本」；改名调起抖音原生键盘**
   - `src/view/pages/profile.ts`：移除 OVL-06 的「存档版本」行与标签宽度采样；打开改名即请求键盘输入，支持输入时实时更新草稿、确认/取消、输入框再次点击重试；键盘不可用时在编辑态内显示 `系统键盘不可用，请稍后重试`，可继续取消。
   - `src/platform/types.ts`：新增 `PlatformKeyboardApi` 与 `PlatformShowKeyboardOptions` / `PlatformKeyboardEvent`。
   - `src/platform/douyin/runtime.ts` + `src/platform/douyin/index.ts`：映射 `tt.showKeyboard`、`tt.hideKeyboard`、`tt.onKeyboardInput/offKeyboardInput`、`tt.onKeyboardConfirm/offKeyboardConfirm`、`tt.onKeyboardComplete/offKeyboardComplete`；缺失 API 返回 `unavailable`。
   - `src/platform/local/fake.ts`：新增可注入 `keyboard` 桩与 `emitKeyboardInput/Confirm/Complete`，用于本地测试。
   - `src/platform/keyboard.ts`：平台键盘会话适配（订阅事件、show/hide、确认/完成收敛、失败中止）。
   - `src/game/runtime.ts` + `src/view/pages/home.ts`：把平台文本输入请求接入主界面与局内设置打开的个人信息页。
   - 测试：`tests/profile.test.mjs`（键盘适配器、打开改名即请求输入、输入实时更新、确认保存、不可用降级）；`tests/platform-douyin.test.mjs`（抖音 API 映射与事件订阅/退订）。

3. **去掉「改名失败：新昵称不能与当前昵称相同」弹窗**
   - `src/view/pages/profile.ts`：同名提交时直接退出编辑态、清空草稿、不写存档、不产生失败提示或 toast。
   - 测试：`tests/profile.test.mjs` 同名场景断言无 `lastNotice`/无错误且编辑态关闭。

4. **清理不会自动关闭的提示弹窗**
   - `src/view/ui/toast.ts`：默认时长统一为 1.5s，failure/warning 不再默认常驻；调用方显式传 `durationMs: 0` 时仍可保留常驻能力。
   - `src/view/pages/settings.ts`：设置页 toast 统一 1500ms。
   - 保留必需确认弹窗（退出/离局、清档、恢复默认、取消匹配、解锁确认等），均沿用既有确认/取消关闭路径。
   - 测试：`tests/ui-kit.test.mjs`（所有 tone 默认 1.5s 自动关闭、非阻塞、显式 0 常驻）；`tests/settings.test.mjs`（设置占位提示 toast 自动消失）。

5. **设置页上下滑动闪屏/底部黑边变化**
   - 根因：画布 backing 覆盖整屏，逻辑坐标 y>1334 的绘制会落入底部黑边；设置页滚动时底部行/文本超出逻辑区域的量变化，导致黑边高度跳动。
   - `src/app/index.ts`：渲染页面与浮层前，在逻辑区域 `(0,0,750,1334)` 内应用 `rect/clip`（兼容不支持 clip 的环境）；`src/view/pages/settings.ts`：设置内容裁剪到固定内容视口，标题栏与底部区域不随滚动变化。
   - `src/platform/types.ts` + `src/platform/local/fake.ts`：补充可选 `rect/clip` 能力与本地桩。
   - 测试：`tests/settings.test.mjs` 新增连续拖动时视口快照不变、不重建画布、标题栏/视口边界稳定、内容裁剪矩形与背景色断言。

6. **设置页「帮助与提示」去掉延迟倒计时项**
   - `src/core/settings/index.ts`：移除 `SETTINGS_COUNTDOWN_PENDING_NOTE` 并从「帮助与提示」分组去掉该说明；保留客服、协议隐私等已批准项。
   - 测试：`tests/settings.test.mjs` 断言帮助分组无 note、全页无「延长倒计时/延迟倒计时/+5s」。

7. **阵法详情 OVL-07 去掉多余说明**
   - `src/view/pages/formation-modal.ts`：移除「槽位按…」技术注记整块（并同步卡片高度），图例「武将格（居中高亮）」改为「武将格」；保留阵法名、六边格槽位、加成与图例、88 关闭热区。
   - 测试：`tests/loadout.test.mjs` 三阵法断言无「槽位按」「居中高亮」「dq」「hex」及 noteLines 已移除。

## 本地验证实际结果

| 命令 | 退出码 | 实际结果 |
|---|---:|---|
| `npm.cmd run typecheck` | 0 | 通过 |
| `npm.cmd test` | 0 | tests 460 / pass 460 / fail 0 |
| `npm.cmd run build:douyin` | 0 | PASS，72 files，2,628,884 bytes，sha256 `79a2738f00884962ccd8d203d728eb7d5004339e84d141cee1d0c28305d675e5` |
| `npm.cmd run package:check` | 0 | PASS，72 files，2,628,884 bytes，sha256 `79a2738f00884962ccd8d203d728eb7d5004339e84d141cee1d0c28305d675e5` |
| `npm.cmd run assets:check` | 0 | PASS，49 resources，1,368,520 bytes，audio 975,348 bytes |
| `npm.cmd run config:check` | 0 | PASS，config_version 2.0.0，35 artifacts |
| `npm.cmd run test:map` | 0 | PASS，244 rows：113 TC + 131 UI-AC |

## 未验证项与下一步

- **未验证（真机/开发者工具）**：抖音真机上 `tt.showKeyboard` 弹出、输入 2–12 字符、确认/取消与隐藏行为；设置页真机连续上/下滑动底部黑边与背景稳定性；OVL-07 三阵法真机视觉间距。本次环境未启动抖音开发者工具，也未连接真机。
- 建议在 E-09 / T-01 真机验收中按以下步骤复核：
  1. 导入 `dist/douyin/`，打开个人信息 → 改名，确认系统键盘弹出、输入与保存/取消、同名提交无残留弹窗。
  2. 打开设置页，连续上下拖动至顶部/底部，观察底部黑边高度是否稳定、点击行与回弹边界是否正常。
  3. 打开阵容页 OVL-07 三个阵法详情，确认无「槽位按」「居中高亮」文字且布局/关闭热区正常。
- 工作区原有 JYKJ-90（B-19 战斗缩放）与 JYKJ-91（F-02 胶囊）未提交改动未纳入本单提交；仅提交 F-03 相关改动。
