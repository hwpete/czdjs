import type { PlatformCanvas2DContext } from "../../platform/types.ts";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../canvas/viewport.ts";
import { drawButton, hitTestButton } from "../ui/button.ts";
import {
  drawText,
  estimateTextWidth,
  fillRoundedRect,
  strokeRoundedRect,
  wrapTextLines,
} from "../ui/draw.ts";
import type { Rect } from "../ui/nine-slice.ts";
import { OVERLAY_MASK_ALPHA, token } from "../ui/tokens.ts";
import type { UiTheme } from "../ui/tokens.ts";

export type PrepTables = Readonly<
  Record<string, readonly Record<string, unknown>[]>
>;

export type PrepRuleGroupKey = "unit" | "name" | "farm";

export interface PrepRuleGroup {
  readonly key: PrepRuleGroupKey;
  readonly label: string;
  readonly charCount: number;
  readonly weightPerChar: number;
  readonly weight: number;
  readonly percent: number;
  readonly percentText: string;
}

export interface PrepRulesModel {
  readonly totalWeight: number;
  readonly groups: readonly PrepRuleGroup[];
  readonly selectedGeneralIds: readonly string[];
  readonly unitWeight: number;
  readonly nameWeight: number;
  readonly farmWeight: number;
  readonly pityEnabled: boolean;
  readonly pityK: number;
}

export const PREP_RULES_TITLE = "征兵规则与概率";
export const PREP_RULES_CLOSE_LABEL = "关闭";
export const PREP_RULES_DIVIDER = "◈";
export const PREP_RULE_LINES: readonly string[] = Object.freeze([
  "规则：每次征兵支付 4 金，从有效池随机抽 1 张字牌放入兵营空槽；兵营满 12 格时提示「兵营已满」，不扣金、不消耗随机抽样。",
  "有效池：合法兵种字 + 农字 + 本局已选武将的姓名字。",
  "逐字权重：兵种字 16 · 姓名字 8 · 农字 4；按当前有效池逐字归一化计算概率，随本局已选武将变化，以当前池实时计算为准。",
  "保底：首版无「最后空槽必出兵种字」保底；姓名字有独立软保底（K=6）。",
]);
export const PREP_RULES_FOOTNOTE =
  "概率百分比、奖池构成、保底机制为随机抽取必填公示项，按发行/合规确认后定稿；不展示付费购买或可交易抽取。关闭后返回备战。";

const DEFAULT_WEIGHTS = Object.freeze({ unit: 16, name: 8, farm: 4 });

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readParam(
  tables: PrepTables | undefined,
  tableName: string,
  key: string,
): unknown {
  const rows = tables?.[tableName];
  if (!Array.isArray(rows)) {
    return undefined;
  }
  for (const row of rows) {
    if (row.key === key) {
      return row.value;
    }
  }
  return undefined;
}

function readPositiveInt(
  tables: PrepTables | undefined,
  tableName: string,
  key: string,
  fallback: number,
): number {
  const value = readParam(tables, tableName, key);
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0
    ? value
    : fallback;
}

function percentValue(weight: number, total: number): number {
  if (total <= 0 || weight <= 0) {
    return 0;
  }
  return Math.round((weight / total) * 10000) / 100;
}

export function buildPrepRulesModel(
  tables: PrepTables | undefined,
  selectedGeneralIds: readonly string[] = [],
): PrepRulesModel {
  const selected = Object.freeze([...selectedGeneralIds]);
  const selectedSet = new Set(selected);
  const characters = Array.isArray(tables?.characters)
    ? tables.characters
    : [];
  const enabled = characters.filter(
    (row) => isRecord(row) && row.enabled !== false,
  );
  const unitCount = enabled.filter((row) => row.char_type === "unit").length;
  const farmCount = enabled.filter((row) => row.char_type === "farm").length;
  const nameCount = enabled.filter(
    (row) =>
      row.char_type === "name" &&
      typeof row.general_id === "string" &&
      selectedSet.has(row.general_id),
  ).length;

  const unitWeightPerChar = readPositiveInt(
    tables,
    "barracks",
    "char_weight_unit",
    DEFAULT_WEIGHTS.unit,
  );
  const nameWeightPerChar = readPositiveInt(
    tables,
    "barracks",
    "char_weight_name",
    DEFAULT_WEIGHTS.name,
  );
  const farmWeightPerChar = readPositiveInt(
    tables,
    "barracks",
    "char_weight_farm",
    DEFAULT_WEIGHTS.farm,
  );
  const pityEnabledValue = readParam(tables, "mode_params", "name_pity_enabled");
  const pityEnabled =
    typeof pityEnabledValue === "boolean" ? pityEnabledValue : true;
  const pityK = readPositiveInt(tables, "mode_params", "name_pity_k", 6);

  const unitWeight = unitCount * unitWeightPerChar;
  const nameWeight = nameCount * nameWeightPerChar;
  const farmWeight = farmCount * farmWeightPerChar;
  const totalWeight = unitWeight + nameWeight + farmWeight;

  const buildGroup = (
    key: PrepRuleGroupKey,
    label: string,
    charCount: number,
    weightPerChar: number,
    weight: number,
  ): PrepRuleGroup => {
    const percent = percentValue(weight, totalWeight);
    return Object.freeze({
      key,
      label,
      charCount,
      weightPerChar,
      weight,
      percent,
      percentText: `${percent.toFixed(2)}%`,
    });
  };

  return Object.freeze({
    totalWeight,
    groups: Object.freeze([
      buildGroup(
        "unit",
        "兵种字",
        unitCount,
        unitWeightPerChar,
        unitWeight,
      ),
      buildGroup("name", "姓名字", nameCount, nameWeightPerChar, nameWeight),
      buildGroup("farm", "农字", farmCount, farmWeightPerChar, farmWeight),
    ]),
    selectedGeneralIds: selected,
    unitWeight,
    nameWeight,
    farmWeight,
    pityEnabled,
    pityK,
  });
}

export function formatPoolWeightNote(rules: PrepRulesModel): string {
  const [unit, name, farm] = rules.groups;
  const parts = [
    `池内合计 ${rules.totalWeight} 权重：`,
    `兵种字 ${unit.charCount} 字×${unit.weightPerChar}＝${unit.weight}`,
    ` · 姓名字 ${name.charCount} 字×${name.weightPerChar}＝${name.weight}`,
    ` · 农字 ${farm.charCount} 字×${farm.weightPerChar}＝${farm.weight}`,
    "；三段百分比逐字归一化并合计 100%。",
  ];
  return parts.join("");
}

export interface PrepRulesLayoutOptions {
  readonly safeTop?: number;
  readonly safeBottom?: number;
  readonly logicalHeight?: number;
}

export interface PrepRuleTextLine {
  readonly text: string;
  readonly y: number;
  readonly size: number;
  readonly colorKey: "text/secondary" | "text/disabled" | "text/primary";
  readonly weight?: "normal" | "bold";
}

export interface PrepRuleProbRowLayout {
  readonly group: PrepRuleGroup;
  readonly rect: Rect;
  readonly labelRect: Rect;
  readonly trackRect: Rect;
  readonly fillRect: Rect;
  readonly percentText: string;
  readonly percentX: number;
}

export interface PrepRulesLayout {
  readonly maskRect: Rect;
  readonly cardRect: Rect;
  readonly innerX: number;
  readonly innerWidth: number;
  readonly titleX: number;
  readonly titleY: number;
  readonly titleSize: number;
  readonly dividerY: number;
  readonly closeButton: Rect;
  readonly closeHitRect: Rect;
  readonly sectionLines: readonly PrepRuleTextLine[];
  readonly probHeadingY: number;
  readonly probHeadingSize: number;
  readonly probRows: readonly PrepRuleProbRowLayout[];
  readonly noteLines: readonly PrepRuleTextLine[];
  readonly footnoteLines: readonly PrepRuleTextLine[];
  readonly overflowed: boolean;
}

const RULES_CARD_PADDING = 24;
const RULES_CARD_MAX_WIDTH = 702;
const RULES_HEADER_HEIGHT = 56;
const RULES_CLOSE_BUTTON_HEIGHT = 88;
const RULES_SECTION_GAP = 12;
const RULES_ROW_HEIGHT = 38;

function wrapLines(
  text: string,
  size: number,
  maxWidth: number,
  maxLines = 6,
): readonly string[] {
  // Keep a small safety margin: estimateTextWidth is approximate for
  // full-width symbols and digits rendered by fallback fonts.
  const raw = wrapTextLines(text, size, Math.max(40, maxWidth - 18), maxLines);
  const merged: string[] = [];
  for (const line of raw) {
    const previous = merged[merged.length - 1];
    if (
      previous !== undefined &&
      /^[，。；、：！？）」』】]/.test(line) &&
      estimateTextWidth(previous + line, size) <= maxWidth
    ) {
      merged[merged.length - 1] = previous + line;
    } else {
      merged.push(line);
    }
  }
  return Object.freeze(merged);
}

export function computePrepRulesLayout(
  theme: UiTheme,
  rules: PrepRulesModel,
  options: PrepRulesLayoutOptions = {},
): PrepRulesLayout {
  const safeTop = Math.max(0, options.safeTop ?? 0);
  const safeBottom = Math.max(0, options.safeBottom ?? 0);
  const logicalHeight = options.logicalHeight ?? LOGICAL_HEIGHT;
  const cardWidth = Math.min(RULES_CARD_MAX_WIDTH, LOGICAL_WIDTH - 48);
  const innerWidth = cardWidth - RULES_CARD_PADDING * 2;
  const innerX = RULES_CARD_PADDING;

  const bodySize = theme.typography.caption;
  const bodyLineHeight = Math.round(bodySize * theme.lineHeight);
  const smallSize = theme.typography.micro;
  const smallLineHeight = Math.round(smallSize * theme.lineHeight);
  const titleSize = theme.typography.h3;
  const probHeadingSize = Math.max(
    theme.typography.body,
    bodySize + 2,
  );

  const availableHeight = logicalHeight - safeTop - safeBottom - 32;

  let cursor = RULES_CARD_PADDING + RULES_HEADER_HEIGHT + 12;
  const sectionLines: PrepRuleTextLine[] = [];
  for (const paragraph of PREP_RULE_LINES) {
    const lines = wrapLines(paragraph, bodySize, innerWidth, 6);
    for (const line of lines) {
      sectionLines.push(
        Object.freeze({
          text: line,
          y: cursor,
          size: bodySize,
          colorKey: "text/secondary" as const,
          weight: "normal" as const,
        }),
      );
      cursor += bodyLineHeight;
    }
    cursor += RULES_SECTION_GAP - 4;
  }

  cursor += 4;
  const probHeadingY = cursor;
  cursor += probHeadingSize + 6;

  const probRows: PrepRuleProbRowLayout[] = [];
  for (const group of rules.groups) {
    const rowRect: Rect = Object.freeze({
      x: innerX,
      y: cursor,
      width: innerWidth,
      height: RULES_ROW_HEIGHT,
    });
    const labelWidth = Math.ceil(estimateTextWidth("兵种字", bodySize)) + 12;
    const percentWidth = Math.ceil(estimateTextWidth("100.00%", bodySize)) + 12;
    const trackX = innerX + labelWidth;
    const trackWidth = Math.max(40, innerWidth - labelWidth - percentWidth - 12);
    const barHeight = 14;
    const trackY = rowRect.y + (RULES_ROW_HEIGHT - barHeight) / 2;
    const percentX = innerX + innerWidth;
    const labelRect: Rect = Object.freeze({
      x: innerX,
      y: rowRect.y,
      width: labelWidth,
      height: RULES_ROW_HEIGHT,
    });
    const trackRect: Rect = Object.freeze({
      x: trackX,
      y: trackY,
      width: trackWidth,
      height: barHeight,
    });
    const fillRect: Rect = Object.freeze({
      x: trackX,
      y: trackY,
      width: trackWidth * Math.max(0, Math.min(1, group.percent / 100)),
      height: barHeight,
    });
    probRows.push(
      Object.freeze({
        group,
        rect: rowRect,
        labelRect,
        trackRect,
        fillRect,
        percentText: group.percentText,
        percentX,
      }),
    );
    cursor += RULES_ROW_HEIGHT;
  }

  cursor += 6;
  const noteLines: PrepRuleTextLine[] = [];
  const noteText = formatPoolWeightNote(rules);
  for (const line of wrapLines(noteText, smallSize, innerWidth, 6)) {
    noteLines.push(
      Object.freeze({
        text: line,
        y: cursor,
        size: smallSize,
        colorKey: "text/disabled" as const,
      }),
    );
    cursor += smallLineHeight;
  }

  cursor += 14;
  const footnoteLines: PrepRuleTextLine[] = [];
  for (const line of wrapLines(PREP_RULES_FOOTNOTE, smallSize, innerWidth, 5)) {
    footnoteLines.push(
      Object.freeze({
        text: line,
        y: cursor,
        size: smallSize,
        colorKey: "text/disabled" as const,
      }),
    );
    cursor += smallLineHeight;
  }

  cursor += 12;
  const closeButton: Rect = Object.freeze({
    x: 0,
    y: cursor,
    width: innerWidth,
    height: RULES_CLOSE_BUTTON_HEIGHT,
  });
  cursor += RULES_CLOSE_BUTTON_HEIGHT + RULES_CARD_PADDING;

  const computedHeight = cursor;
  const overflowed = computedHeight > availableHeight;
  const cardHeight = Math.min(computedHeight, availableHeight);
  const centeredTop =
    safeTop + 16 + Math.max(0, Math.round((availableHeight - cardHeight) / 2));
  const cardX = Math.round((LOGICAL_WIDTH - cardWidth) / 2);
  const cardRect: Rect = Object.freeze({
    x: cardX,
    y: centeredTop,
    width: cardWidth,
    height: cardHeight,
  });

  const shift = (y: number): number => cardRect.y + y;
  const shiftRect = (rect: Rect): Rect =>
    Object.freeze({
      x: cardRect.x + rect.x,
      y: cardRect.y + rect.y,
      width: rect.width,
      height: rect.height,
    });
  const shiftedSection = sectionLines.map((line) =>
    Object.freeze({ ...line, y: shift(line.y) }),
  );
  const shiftedNote = noteLines.map((line) =>
    Object.freeze({ ...line, y: shift(line.y) }),
  );
  const shiftedFootnote = footnoteLines.map((line) =>
    Object.freeze({ ...line, y: shift(line.y) }),
  );
  const shiftedRows = probRows.map((row) =>
    Object.freeze({
      ...row,
      rect: shiftRect(row.rect),
      labelRect: shiftRect(row.labelRect),
      trackRect: shiftRect(row.trackRect),
      fillRect: shiftRect(row.fillRect),
    }),
  );

  const closeButtonRect = shiftRect({
    x: RULES_CARD_PADDING,
    y: closeButton.y,
    width: closeButton.width,
    height: closeButton.height,
  });

  const closeVisualSize = 48;
  const closeVisualX = cardRect.x + cardRect.width - RULES_CARD_PADDING - closeVisualSize;
  const closeVisualY = cardRect.y + RULES_CARD_PADDING - 4;
  const closeHitRect: Rect = Object.freeze({
    x: Math.min(
      closeVisualX + closeVisualSize / 2 - 44,
      cardRect.x + cardRect.width - 88 - 4,
    ),
    y: Math.max(
      cardRect.y + 4,
      closeVisualY + closeVisualSize / 2 - 44,
    ),
    width: 88,
    height: 88,
  });

  return Object.freeze({
    maskRect: Object.freeze({
      x: 0,
      y: 0,
      width: LOGICAL_WIDTH,
      height: logicalHeight,
    }),
    cardRect,
    innerX: cardRect.x + RULES_CARD_PADDING,
    innerWidth,
    titleX: cardRect.x + RULES_CARD_PADDING,
    titleY: cardRect.y + RULES_CARD_PADDING + RULES_HEADER_HEIGHT / 2,
    titleSize,
    dividerY: cardRect.y + RULES_CARD_PADDING + RULES_HEADER_HEIGHT,
    closeButton: closeButtonRect,
    closeHitRect,
    sectionLines: Object.freeze(shiftedSection),
    probHeadingY: shift(probHeadingY),
    probHeadingSize,
    probRows: Object.freeze(shiftedRows),
    noteLines: Object.freeze(shiftedNote),
    footnoteLines: Object.freeze(shiftedFootnote),
    overflowed,
  });
}

export function hitTestPrepRules(
  layout: PrepRulesLayout,
  x: number,
  y: number,
): "close" | "backdrop" | null {
  const hit = layout.closeHitRect;
  if (
    x >= hit.x &&
    x <= hit.x + hit.width &&
    y >= hit.y &&
    y <= hit.y + hit.height
  ) {
    return "close";
  }
  const card = layout.cardRect;
  if (
    x >= card.x &&
    x <= card.x + card.width &&
    y >= card.y &&
    y <= card.y + card.height
  ) {
    return null;
  }
  return "backdrop";
}

export function drawPrepRulesModal(
  context: PlatformCanvas2DContext,
  theme: UiTheme,
  rules: PrepRulesModel,
  layout: PrepRulesLayout,
): void {
  context.save();
  context.globalAlpha = OVERLAY_MASK_ALPHA;
  context.fillStyle = token(theme, "bg/overlay");
  context.fillRect(
    layout.maskRect.x,
    layout.maskRect.y,
    layout.maskRect.width,
    layout.maskRect.height,
  );
  context.restore();

  const card = layout.cardRect;
  fillRoundedRect(
    context,
    card.x,
    card.y,
    card.width,
    card.height,
    theme.radius.overlay,
    token(theme, "bg/base"),
  );
  strokeRoundedRect(
    context,
    card.x,
    card.y,
    card.width,
    card.height,
    theme.radius.overlay,
    token(theme, "line/strong"),
    theme.stroke.l2,
  );

  drawText(context, PREP_RULES_TITLE, layout.titleX, layout.titleY, {
    size: layout.titleSize,
    color: token(theme, "text/primary"),
    weight: "bold",
    align: "left",
    baseline: "middle",
    family: "serif",
  });

  const closeVisualSize = 48;
  const closeHit = layout.closeHitRect;
  const closeVisualX = closeHit.x + (closeHit.width - closeVisualSize) / 2;
  const closeVisualY = closeHit.y + (closeHit.height - closeVisualSize) / 2;
  fillRoundedRect(
    context,
    closeVisualX,
    closeVisualY,
    closeVisualSize,
    closeVisualSize,
    theme.radius.panel,
    token(theme, "bg/raised"),
  );
  strokeRoundedRect(
    context,
    closeVisualX,
    closeVisualY,
    closeVisualSize,
    closeVisualSize,
    theme.radius.panel,
    token(theme, "line/strong"),
    theme.stroke.l2,
  );
  drawText(
    context,
    "×",
    closeVisualX + closeVisualSize / 2,
    closeVisualY + closeVisualSize / 2,
    {
      size: theme.typography.body,
      color: token(theme, "text/primary"),
      weight: "bold",
      align: "center",
      baseline: "middle",
    },
  );

  context.save();
  context.fillStyle = token(theme, "line/list");
  context.fillRect(layout.innerX, layout.dividerY, layout.innerWidth, 1);
  context.restore();

  for (const line of layout.sectionLines) {
    drawText(context, line.text, layout.innerX, line.y, {
      size: line.size,
      color: token(theme, line.colorKey),
      weight: line.weight,
      align: "left",
      baseline: "top",
    });
  }

  drawText(
    context,
    "当前池概率速览",
    layout.innerX,
    layout.probHeadingY,
    {
      size: layout.probHeadingSize,
      color: token(theme, "text/primary"),
      weight: "bold",
      align: "left",
      baseline: "top",
    },
  );

  for (const row of layout.probRows) {
    drawText(
      context,
      row.group.label,
      row.labelRect.x,
      row.labelRect.y + row.labelRect.height / 2,
      {
        size: theme.typography.caption,
        color: token(theme, "text/secondary"),
        align: "left",
        baseline: "middle",
      },
    );
    fillRoundedRect(
      context,
      row.trackRect.x,
      row.trackRect.y,
      row.trackRect.width,
      row.trackRect.height,
      2,
      token(theme, "bg/raised2"),
    );
    strokeRoundedRect(
      context,
      row.trackRect.x,
      row.trackRect.y,
      row.trackRect.width,
      row.trackRect.height,
      2,
      token(theme, "line/soft"),
      theme.stroke.l1,
    );
    if (row.fillRect.width > 0) {
      fillRoundedRect(
        context,
        row.fillRect.x,
        row.fillRect.y,
        row.fillRect.width,
        row.fillRect.height,
        2,
        token(theme, "action/primary"),
      );
    }
    drawText(
      context,
      row.percentText,
      row.percentX,
      row.rect.y + row.rect.height / 2,
      {
        size: theme.typography.caption,
        color: token(theme, "text/primary"),
        weight: "bold",
        align: "right",
        baseline: "middle",
      },
    );
  }

  for (const line of layout.noteLines) {
    drawText(context, line.text, layout.innerX, line.y, {
      size: line.size,
      color: token(theme, line.colorKey),
      align: "left",
      baseline: "top",
    });
  }
  for (const line of layout.footnoteLines) {
    drawText(context, line.text, layout.innerX, line.y, {
      size: line.size,
      color: token(theme, line.colorKey),
      align: "left",
      baseline: "top",
    });
  }

  drawButton(context, theme, {
    id: "prep-rules-close",
    rect: layout.closeButton,
    label: PREP_RULES_CLOSE_LABEL,
    variant: "primary",
  });
}

export function hitTestPrepRulesCloseButton(
  layout: PrepRulesLayout,
  x: number,
  y: number,
): boolean {
  return hitTestButton(
    {
      id: "prep-rules-close",
      rect: layout.closeButton,
      label: PREP_RULES_CLOSE_LABEL,
      variant: "primary",
    },
    x,
    y,
  );
}
