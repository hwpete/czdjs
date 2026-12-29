# UI v1.3 资产应用逐项对照表（JYKJ-177）

- 资产总数：46 条清单 + 1 条 U2 附录；逐项结果：45 项已应用，2 项跳过，0 项待确认。
- 已应用项：运行时资源 manifest / `getUiAsset` / `getUiSprite` 读取图集；异常或上下文无 `drawImage` 时自动回退旧绘制。
- 跳过项：不新增分页功能、不编造未入数据项；见对应行说明。

| 序号 | 资产ID | 状态 | 应用位置 | 实现方式/变体 | 回退 |
|---:|---|---|---|---|---|
| 1 | `glyph_business_12` | 已应用 | src/view/ui/assets.ts:380 drawUiBusinessGlyph；src/view/pages/battle.ts drawToken、prep.ts drawPrepCard、loadout.ts drawGeneralRow、dex.ts drawDexCell、match.ts drawSlot 调用 | 字形精灵 1x/2x，按字符映射，宿主文字/描边回退 | 缺失或绘制失败回退原文字绘制 |
| 2 | `title_home_brand` | 已应用 | src/view/pages/boot.ts:412；src/view/pages/home.ts:1273 | main 750x104 透明标题图，宿主不烘焙文字 | 缺失时回退旧 serif 文本 |
| 3 | `button_primary_9slice` | 已应用 | src/view/ui/button.ts:329 | normal/pressed/disabled/loading 九宫 slice 26；资产可用时文字层改用金色底深色字 | 缺失时回退旧按钮填充/描边 |
| 4 | `button_secondary_9slice` | 已应用 | src/view/ui/button.ts:332 | normal/pressed/disabled/loading 九宫 slice 26；资产可用时浅字 | 缺失时回退旧按钮填充/描边 |
| 5 | `button_icon_frame` | 已应用 | src/view/pages/battle.ts:2087；src/view/pages/dex.ts:2598；src/view/pages/formation-modal.ts:376；src/view/pages/home.ts:814；src/view/pages/loadout.ts:1625；src/view/pages/tech-readonly.ts:572 | normal/pressed/disabled/selected 88x88 贴图，宿主图标居中覆盖；同时用于各关闭按钮 | 缺失时回退旧圆角方形 |
| 6 | `nav_global` | 已应用 | src/view/pages/home.ts:1454 | tab_default/tab_selected 贴图，宿主导航文字叠加；保留底部 3×88 热区 | 缺失时回退旧 drawButton |
| 7 | `mode_button` | 已应用 | src/view/pages/home.ts:890 | human_selected/human_default/player_disabled 按状态贴图，保留宿主 glyph/label/tag | 缺失时回退旧面板 |
| 8 | `rail_entry` | 已应用 | src/view/pages/home.ts:974；src/view/pages/home.ts:1000；src/view/pages/home.ts:1031 | rail_handle_expand/collapse 与 event/month/shop/wiki 贴图，宿主文字/标签叠加 | 缺失时回退旧面板 |
| 9 | `panel_dialog` | 已应用 | src/view/pages/battle.ts:2009；src/view/pages/boot.ts:467；src/view/pages/formation-modal.ts:326；src/view/pages/loadout.ts:3096；src/view/pages/lock-reveal.ts:717；src/view/pages/match.ts:810 | dialog_9slice / detail_sheet_9slice，slice 26 或 [34,34,34,26]；宿主文字保留 | 缺失时回退旧圆角面板 |
| 10 | `chip_tab_badge` | 已应用 | src/view/pages/battle.ts:855；src/view/pages/battle.ts:2045；src/view/pages/dex.ts:886；src/view/pages/dex.ts:1433；src/view/pages/dex.ts:3090；src/view/pages/home.ts:947 | chip/tab/badge 变体按状态选择（selected/disabled/level/chip_*），九宫/原图贴图，宿主文字由各页面绘制 | 缺失时回退旧 pill/panel 绘制 |
| 11 | `page_pill_dots` | 跳过（不适用） | — | — | 当前页面无分页/轮播语义（图鉴/资料为连续滚动）；不新增分页行为，避免制造假指示器 |
| 12 | `bar_wall` | 已应用 | src/view/pages/battle.ts:684；src/view/pages/lock-reveal.ts:476；src/view/pages/prep.ts:2156 | 按 ally/enemy × normal/low/broken 变体九宫拉伸，保留宿主血量文字/比例轨道 | 缺失时回退旧圆角墙条 |
| 13 | `bar_hp` | 已应用 | src/view/pages/battle.ts:1156 | 运行时 sprite/九宫按清单变体映射，字体/数值由宿主文字层叠加 | 缺失或绘制失败时回退旧绘制 |
| 14 | `timer_ring` | 已应用 | src/view/pages/battle.ts:896；src/view/pages/lock-reveal.ts:441；src/view/pages/match.ts:1416；src/view/pages/prep.ts:2663 | topbar: digit_base_normal/warning；匹配倒计时: ring_normal | 缺失时回退原色块与数字 |
| 15 | `marker_damage` | 已应用 | src/view/pages/battle.ts:1102 | 运行时 sprite/九宫按清单变体映射，字体/数值由宿主文字层叠加 | 缺失或绘制失败时回退旧绘制 |
| 16 | `focus_selection_states` | 已应用 | src/view/ui/tokens.ts:100,128 focus/ring；src/view/ui/button.ts:238 drawAssetFocusRing、395 焦点描边 | 程序令牌：#FFE98A 4px 外环 + #0D0A16 3px 间隙；选中/焦点/按下态仍由状态机驱动 | — |
| 17 | `form_diagram_3` | 已应用 | src/view/pages/loadout.ts:2167；src/view/pages/prep.ts:1651 | 运行时 sprite/九宫按清单变体映射，字体/数值由宿主文字层叠加 | 缺失或绘制失败时回退旧绘制 |
| 18 | `comp_modal_confirm` | 已应用 | src/view/pages/confirm.ts:459 | 运行时 sprite/九宫按清单变体映射，字体/数值由宿主文字层叠加 | 缺失或绘制失败时回退旧绘制 |
| 19 | `comp_slot_card` | 已应用 | src/view/pages/battle.ts:2170；src/view/pages/loadout.ts:1693；src/view/pages/tech-readonly.ts:698 | current/selected/empty/row，按出战槽/科技行尺寸使用 | 缺失时回退旧虚线/实线槽位 |
| 20 | `comp_formation_badge` | 已应用 | src/view/pages/battle.ts:1435 | formed 460x106 缩放显示于阵型提示标签，宿主 formation name 居中覆盖 | 缺失时回退旧土色 label |
| 21 | `empty_state_icons` | 已应用 | src/view/pages/boot.ts:635；src/view/pages/coming-soon.ts:160；src/view/pages/dex.ts:1338；src/view/pages/loadout.ts:2839；src/view/pages/reconnect.ts:593；src/view/pages/reference.ts:688 | 按 empty_* 状态使用 2x 源，64/96/128 视觉尺寸 | 缺失时回退旧占位图标 |
| 22 | `decor_cloud_fret` | 已应用 | src/view/ui/modal.ts:172 | l2_9slice，slice 36，作为通用确认框 L2 面板底纹 | 缺失时回退旧 bg/selected 面板 |
| 23 | `button_danger_9slice` | 已应用 | src/view/ui/button.ts:331 | normal/pressed/disabled/focus 九宫 slice 26，危险操作专用 | 缺失时回退旧危险描边按钮 |
| 24 | `tech_card` | 已应用 | src/view/pages/tech.ts:1697 | 根据 confirmed/disabled/provisional/default 映射 confirmed/insufficient/selected/default/normal；保留宿主文字/数值 | 缺失时回退旧 card fill/stroke |
| 25 | `bar_progress_fragment_farm` | 已应用 | src/view/pages/dex.ts:1208；src/view/pages/loadout.ts:2222；src/view/pages/prep.ts:2530；src/view/pages/prep.ts:2870 | 裁剪顶部 8px 进度带并按 ratio 裁剪填充；用于碎片/屯田/换字进度 | 缺失时回退旧进度条 |
| 26 | `ico_action_family` | 已应用 | src/view/pages/battle.ts:2115；src/view/pages/dex.ts:2626；src/view/pages/formation-modal.ts:404；src/view/pages/home.ts:841；src/view/pages/loadout.ts:1653；src/view/pages/settings.ts:958 | 运行时 sprite/九宫按清单变体映射，字体/数值由宿主文字层叠加 | 缺失或绘制失败时回退旧绘制 |
| 27 | `ico_state_reasons` | 已应用 | src/view/pages/match.ts:1354；src/view/pages/prep.ts:2427 | 状态图标 48 逻辑尺寸 (1x/2x) | 缺失时回退原文字/符号 |
| 28 | `ico_equip_system4` | 已应用 | src/view/pages/dex.ts:1122；src/view/pages/loadout.ts:3029 | 运行时 sprite/九宫按清单变体映射，字体/数值由宿主文字层叠加 | 缺失或绘制失败时回退旧绘制 |
| 29 | `ico_equip_ui_extra` | 跳过（无数据） | — | — | 配置表未包含清单额外 6 件装备 ID；遵循“不编造未入数据项” |
| 30 | `ico_tech` | 已应用 | src/view/pages/battle.ts:2219；src/view/pages/tech-readonly.ts:747；src/view/pages/tech.ts:1723；src/view/pages/tech.ts:2150 | 运行时 sprite/九宫按清单变体映射，字体/数值由宿主文字层叠加 | 缺失或绘制失败时回退旧绘制 |
| 31 | `ico_fragment_unlock` | 已应用 | src/view/pages/dex.ts:1158；src/view/pages/result.ts:703 | 运行时 sprite/九宫按清单变体映射，字体/数值由宿主文字层叠加 | 缺失或绘制失败时回退旧绘制 |
| 32 | `comp_toast_banner` | 已应用 | src/view/ui/toast.ts:150 | 按 tone 使用 failure/info/success/warning，slice 22，文本左内缩 66 | 缺失时回退旧 toast 色条 |
| 33 | `comp_detail_card` | 已应用 | src/view/pages/battle.ts:1482；src/view/pages/dex.ts:3039；src/view/pages/tech-readonly.ts:491；src/view/pages/tech.ts:2120 | unit/equip/tech 变体作为详情面板背景（九宫 inset 24），宿主数据覆盖 | 缺失时回退旧详情面板 |
| 34 | `comp_drawer_panel` | 已应用 | src/view/pages/loadout.ts:2433 | expanded 750x620 九宫 inset 32，用于兵种池底部抽屉面板 | 缺失时回退旧抽屉底色 |
| 35 | `comp_tab_segment` | 已应用 | src/view/pages/settings.ts:1048 | segment/segment_focus，使用两段动效标准/简化布局 | 缺失时回退旧分段按钮 |
| 36 | `comp_farm_row` | 已应用 | src/view/pages/prep.ts:2295 | 按槽位状态映射 empty/tilling/producing/full/lack_gold/5grid_producing，整行底图，宿主槽位文本/状态保留 | 缺失时回退旧屯田格 |
| 37 | `comp_dex_cell` | 已应用 | src/view/pages/dex.ts:993 | locked/owned/unlockable/owned_equipped，卡片底图，宿主进度/标签覆盖 | 缺失时回退旧卡片 |
| 38 | `comp_match_card` | 已应用 | src/view/pages/match.ts:836；src/view/pages/match.ts:847；src/view/pages/match.ts:872 | pending/ready/ally，面板背景，保留宿主头像/名字/容错占位 | 缺失时回退旧面板 |
| 39 | `comp_general_row` | 已应用 | src/view/pages/loadout.ts:1954 | locked/selected/unlocked/unlocked_84，列表行背景，宿主文字覆盖 | 缺失时回退旧列表行 |
| 40 | `comp_hex_formation_modal` | 已应用 | src/view/pages/formation-modal.ts:358 | 按 formationId 映射 qinglong/shemao/bagua，作为阵法弹窗背景低透明度底纹；动态阵位/加成仍由宿主绘制 | 缺失时回退旧 modal 面板 |
| 41 | `comp_avatar_frame` | 已应用 | src/view/pages/home.ts:1218；src/view/pages/match.ts:698；src/view/pages/profile.ts:964 | frame_56/frame_72/placeholder_56，叠在宿主头像圆和文字上 | 缺失时回退旧圆圈描边 |
| 42 | `comp_switch_toggle` | 已应用 | src/view/pages/settings.ts:1002 | on/off/disabled 56x32 九宫拉伸，保留 88 热区与状态文字 | 缺失时回退旧自绘轨道+滑块 |
| 43 | `comp_text_input` | 已应用 | src/view/pages/profile.ts:1344 | default/focus/error，九宫拉伸于改名输入框，宿主文字/错误层保留 | 缺失时回退旧输入框 |
| 44 | `comp_result_reward_card` | 已应用 | src/view/pages/result.ts:823 | win/nonwin 654x420 / 654x260 经 drawUiFramedPanel 用作奖励面板外框/圆角底；内部按主题渐变重铺并保留宿主动态内容，避免烘焙占位条覆盖真实数据 | 缺失时回退旧面板 |
| 45 | `comp_battle_banner` | 已应用 | src/view/pages/battle.ts:1342；src/view/pages/battle.ts:1362 | formed/scattered/info 单条；3 条时使用 queue3 整体背景；宿主文案保留 | 缺失时回退旧半透明圆角条 |
| 46 | `comp_loading_indicator` | 已应用 | src/view/pages/boot.ts:578；src/view/pages/prep.ts:2825；src/view/pages/prep.ts:3380；src/view/pages/reconnect.ts:539 | boot loading: bar/bar_reduced；reconnect/锁定遮罩: connect；备战换字: spinner | 缺失时回退原进度条/文字 |
| 47 | `glyph_card_frames_v1` | 已应用 | src/view/pages/prep.ts:2718 | 运行时 sprite/九宫按清单变体映射，字体/数值由宿主文字层叠加 | 缺失或绘制失败时回退旧绘制 |
