import {
  createLoadoutCatalog,
  validateLoadout,
} from "../loadout/index.ts";
import type {
  LoadoutCatalog,
  LoadoutSaveLike,
  LoadoutValidation,
} from "../loadout/index.ts";
import type { SaveData } from "../save/index.ts";
import type { HomeTableRows } from "./reference.ts";

export {
  buildReferenceModel,
  REFERENCE_EMPTY_DESCRIPTION,
  REFERENCE_EMPTY_HEADING,
  REFERENCE_EMPTY_ICON,
  REFERENCE_NO_TERRAIN_TAG,
  REFERENCE_RETURN_LABEL,
  REFERENCE_TITLE,
} from "./reference.ts";
export type {
  HomeTableRows,
  ReferenceFormationItem,
  ReferenceMapLine,
  ReferenceModel,
  ReferenceTechFamilyItem,
  ReferenceTechTierItem,
  ReferenceUnitItem,
} from "./reference.ts";

export const HOME_SCREEN_ID = "SCR-01" as const;
export const HOME_PAGE_ID = "SCR-01" as const;
export const HOME_NO_POPUP_WINDOW_MS = 5000;

export const HOME_STATE_IDS = Object.freeze({
  default: "SCR01-M01",
  returning: "SCR01-M02",
  invalidLoadout: "SCR01-M03",
  ladderClosed: "SCR01-M04",
  selectAi: "SCR01-M05",
  playerDisabled: "SCR01-M06",
  systemBack: "SCR01-M07",
  reference: "SCR01-M08",
  railToggle: "SCR01-M09",
  teachingRequired: "SCR01-M10",
  teachingPaused: "SCR01-M11",
} as const);

export type HomeStateId =
  (typeof HOME_STATE_IDS)[keyof typeof HOME_STATE_IDS];

export const HOME_BRAND_TITLE = "字战三国";
export const HOME_MODE_LABEL = "选择对战模式";
export const HOME_TEACHING_PAUSED_LABEL =
  "首局强制教学 · 完成后解锁人机";
export const HOME_LADDER_TEXT = "天梯未开放";
export const HOME_LADDER_CLOSED_REASON =
  "天梯未开放：首版仅提供 AI 本地对局";
export const HOME_PLAYER_DISABLED_REASON =
  "玩家对战未开放：首版仅支持人机对战";
export const HOME_INVALID_LOADOUT_ACTION_LABEL = "去配置阵容";
export const HOME_PROFILE_LABEL = "个人信息";
export const HOME_SETTINGS_GLYPH = "置";
export const HOME_SETTINGS_LABEL = "设置";
export const HOME_TUTORIAL_GLYPH = "教";
export const HOME_TUTORIAL_LABEL = "教程";
export const HOME_CAPSULE_LABEL = "胶囊避让区";
export const HOME_RAIL_EXPAND_GLYPH = "›";
export const HOME_RAIL_EXPAND_LABEL = "展开";
export const HOME_RAIL_COLLAPSE_GLYPH = "‹";
export const HOME_RAIL_COLLAPSE_LABEL = "收起";
export const HOME_SIDEBAR_REVISIT_GLYPH = "栏";
export const HOME_SIDEBAR_REVISIT_LABEL = "侧边栏复访入口（待接入）";
export const HOME_TEACHING_REQUIRED_TEXT = "首局强制教学 · 正在进入教学…";

export type HomeModeId = "ai" | "player";

export interface HomeModeDefinition {
  readonly id: HomeModeId;
  readonly glyph: string;
  readonly label: string;
  readonly enabled: boolean;
  readonly tag: string | null;
}

export const HOME_MODES: readonly HomeModeDefinition[] = Object.freeze([
  Object.freeze({
    id: "ai",
    glyph: "人",
    label: "人机",
    enabled: true,
    tag: null,
  }),
  Object.freeze({
    id: "player",
    glyph: "玩",
    label: "玩家",
    enabled: false,
    tag: "未开放",
  }),
]);

export const HOME_TEACHING_CONTINUE = Object.freeze({
  glyph: "教",
  label: "继续教学",
  tag: "首局教学",
});

export type HomeRailItemId = "shop" | "monthly" | "activity" | "reference";
export type HomeComingSoonKind = "shop" | "monthly" | "activity";

export interface HomeRailItemDefinition {
  readonly id: HomeRailItemId;
  readonly glyph: string;
  readonly label: string;
  readonly tag: string;
  readonly group: "commerce" | "reference";
  readonly comingSoonKind: HomeComingSoonKind | null;
}

export const HOME_RAIL_ITEMS: readonly HomeRailItemDefinition[] =
  Object.freeze([
    Object.freeze({
      id: "shop",
      glyph: "商",
      label: "商城",
      tag: "即将开放",
      group: "commerce",
      comingSoonKind: "shop",
    }),
    Object.freeze({
      id: "monthly",
      glyph: "月",
      label: "月卡",
      tag: "即将开放",
      group: "commerce",
      comingSoonKind: "monthly",
    }),
    Object.freeze({
      id: "activity",
      glyph: "演",
      label: "活动",
      tag: "即将开放",
      group: "commerce",
      comingSoonKind: "activity",
    }),
    Object.freeze({
      id: "reference",
      glyph: "资",
      label: "资料",
      tag: "百科",
      group: "reference",
      comingSoonKind: null,
    }),
  ]);

export type HomeNavId = "lineup" | "battle" | "dex";

export interface HomeNavDefinition {
  readonly id: HomeNavId;
  readonly label: string;
}

export const HOME_NAV_ITEMS: readonly HomeNavDefinition[] = Object.freeze([
  Object.freeze({ id: "lineup", label: "阵容" }),
  Object.freeze({ id: "battle", label: "对局" }),
  Object.freeze({ id: "dex", label: "图鉴" }),
]);

export const HOME_ACTIVE_NAV_ID: HomeNavId = "battle";
export const HOME_SELECTED_MODE_ID: HomeModeId = "ai";

export type HomeNoticeTone = "info" | "warning" | "failure" | "success";
export type HomeNoticeAction = "open-loadout";

export interface HomeNotice {
  readonly tone: HomeNoticeTone;
  readonly text: string;
  readonly action: HomeNoticeAction | null;
  readonly actionLabel: string | null;
  readonly stateId: HomeStateId;
}

export interface HomeLoadoutSummary {
  readonly configAvailable: boolean;
  readonly valid: boolean;
  readonly issueCount: number;
  readonly firstIssue: string | null;
  readonly selectedCount: number;
  readonly maxSelected: number;
  readonly validation: LoadoutValidation | null;
}

export interface HomeBaseStateInput {
  readonly teachingCompleted: boolean;
  readonly teachingPaused: boolean;
  readonly loadoutValid: boolean;
  readonly hasHistory: boolean;
}

export function resolveHomeBaseStateId(
  input: HomeBaseStateInput,
): HomeStateId {
  if (!input.teachingCompleted) {
    return input.teachingPaused
      ? HOME_STATE_IDS.teachingPaused
      : HOME_STATE_IDS.teachingRequired;
  }
  if (!input.loadoutValid) {
    return HOME_STATE_IDS.invalidLoadout;
  }
  return input.hasHistory
    ? HOME_STATE_IDS.returning
    : HOME_STATE_IDS.default;
}

export function hasHomeHistory(
  save: Pick<SaveData, "meta">,
  settledMatchIds?: readonly string[],
): boolean {
  return (
    save.meta.matches_played > 0 ||
    (settledMatchIds !== undefined && settledMatchIds.length > 0)
  );
}

export function createHomeLoadoutCatalog(
  tables: HomeTableRows | null | undefined,
): LoadoutCatalog | null {
  if (!tables) return null;
  try {
    return createLoadoutCatalog(tables);
  } catch {
    return null;
  }
}

export function evaluateHomeLoadout(
  catalog: LoadoutCatalog | null,
  save: LoadoutSaveLike,
): HomeLoadoutSummary {
  const selectedCount = save.loadout?.selected_generals.length ?? 0;
  if (!catalog) {
    return Object.freeze({
      configAvailable: false,
      valid: false,
      issueCount: 1,
      firstIssue: "阵容配置未加载",
      selectedCount,
      maxSelected: 0,
      validation: null,
    });
  }
  const validation = validateLoadout(catalog, save, save.loadout ?? {
    selected_generals: [],
  });
  const first = validation.issues[0];
  return Object.freeze({
    configAvailable: true,
    valid: validation.ok,
    issueCount: validation.issues.length,
    firstIssue: first?.message ?? null,
    selectedCount,
    maxSelected: validation.maxSelected,
    validation,
  });
}

export function buildInvalidLoadoutNotice(
  summary: HomeLoadoutSummary,
): HomeNotice {
  const reason = summary.firstIssue ?? "阵容校验未通过";
  return Object.freeze({
    tone: "warning",
    text: `无合法阵容：${reason}；请前往阵容配置`,
    action: "open-loadout",
    actionLabel: HOME_INVALID_LOADOUT_ACTION_LABEL,
    stateId: HOME_STATE_IDS.invalidLoadout,
  });
}

export function buildPlayerDisabledNotice(): HomeNotice {
  return Object.freeze({
    tone: "warning",
    text: HOME_PLAYER_DISABLED_REASON,
    action: null,
    actionLabel: null,
    stateId: HOME_STATE_IDS.playerDisabled,
  });
}

export function buildLadderClosedNotice(): HomeNotice {
  return Object.freeze({
    tone: "info",
    text: HOME_LADDER_CLOSED_REASON,
    action: null,
    actionLabel: null,
    stateId: HOME_STATE_IDS.ladderClosed,
  });
}

export function homeAllowsPopups(
  enteredAt: number | null,
  now: number,
): boolean {
  if (enteredAt === null) return false;
  return now - enteredAt >= HOME_NO_POPUP_WINDOW_MS;
}
