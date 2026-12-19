import { hexDistance, type AxialCoord } from "../hex/index.ts";
import { compareOrderKey } from "../movement/index.ts";
import type { CombatSide } from "./config.ts";

export type TargetKind = "unit" | "general" | "farmer";

export interface TargetCandidate {
  readonly id: string;
  readonly side: CombatSide;
  readonly kind: TargetKind;
  readonly confirmSeq: number;
  readonly cell: AxialCoord | null;
  readonly hp: number;
}

export interface AttackerView {
  readonly side: CombatSide;
  readonly cell: AxialCoord;
  readonly rangeValue: number;
}

export type CombatOutcomeResult = "ally_win" | "enemy_win" | "draw" | "ongoing";

/**
 * Farmers live in the city farm strip and never enter the battlefield target
 * pool; dead or off-field entries are also skipped.
 */
export function isTargetableCandidate(candidate: TargetCandidate): boolean {
  return (
    candidate.kind !== "farmer" &&
    candidate.hp > 0 &&
    candidate.cell !== null
  );
}

function frontKey(candidate: TargetCandidate): number {
  const row = (candidate.cell as AxialCoord).r;
  // "More front" means closer to the target's enemy: enemy units are more
  // front at larger row, ally units are more front at smaller row.
  return candidate.side === "enemy" ? -row : row;
}

/**
 * target_priority=nearest_front_low_hp:
 * hex distance asc -> more front -> lower HP -> order_key=(confirm_seq,unit_id).
 */
export function compareTargetPriority(
  attacker: AttackerView,
  left: TargetCandidate,
  right: TargetCandidate,
): number {
  const leftCell = left.cell as AxialCoord;
  const rightCell = right.cell as AxialCoord;
  const leftDistance = hexDistance(attacker.cell, leftCell);
  const rightDistance = hexDistance(attacker.cell, rightCell);
  if (leftDistance !== rightDistance) return leftDistance - rightDistance;
  const leftFront = frontKey(left);
  const rightFront = frontKey(right);
  if (leftFront !== rightFront) return leftFront - rightFront;
  if (left.hp !== right.hp) return left.hp - right.hp;
  return compareOrderKey(
    { confirmSeq: left.confirmSeq, unitId: left.id },
    { confirmSeq: right.confirmSeq, unitId: right.id },
  );
}

export function selectAttackTarget(
  attacker: AttackerView,
  candidates: readonly TargetCandidate[],
): TargetCandidate | null {
  if (
    !Number.isInteger(attacker.cell.q) ||
    !Number.isInteger(attacker.cell.r) ||
    !Number.isSafeInteger(attacker.rangeValue) ||
    attacker.rangeValue < 1
  ) {
    return null;
  }
  const inRange: TargetCandidate[] = [];
  for (const candidate of candidates) {
    if (candidate.side === attacker.side) continue;
    if (!isTargetableCandidate(candidate)) continue;
    const distance = hexDistance(attacker.cell, candidate.cell as AxialCoord);
    if (distance > attacker.rangeValue) continue;
    inRange.push(candidate);
  }
  if (inRange.length === 0) return null;
  inRange.sort((left, right) => compareTargetPriority(attacker, left, right));
  return inRange[0];
}

/**
 * Unit-vs-unit damage: max(1, floor(attack * 100 / (100 + targetDefense))).
 */
export function computeUnitDamage(attack: number, targetDefense: number): number {
  if (!Number.isSafeInteger(attack) || attack < 0) {
    throw new RangeError("attack must be a non-negative safe integer");
  }
  if (!Number.isSafeInteger(targetDefense) || targetDefense < 0) {
    throw new RangeError("targetDefense must be a non-negative safe integer");
  }
  return Math.max(1, Math.floor((attack * 100) / (100 + targetDefense)));
}

/**
 * Wall base damage before reduction/shield:
 * max(1, floor(attack * wall_damage_coef)); coef is fixed-point x1000.
 */
export function computeWallBaseDamage(
  attack: number,
  wallDamageCoefFixed: number,
): number {
  if (!Number.isSafeInteger(attack) || attack < 0) {
    throw new RangeError("attack must be a non-negative safe integer");
  }
  if (!Number.isSafeInteger(wallDamageCoefFixed) || wallDamageCoefFixed < 0) {
    throw new RangeError("wallDamageCoefFixed must be a non-negative safe integer");
  }
  return Math.max(1, Math.floor((attack * wallDamageCoefFixed) / 1000));
}

/**
 * Final-round wall ratio comparison using integer cross multiplication:
 * allyHp / allyMax ? enemyHp / enemyMax <=> allyHp*enemyMax ? enemyHp*allyMax.
 * Equal ratio is a draw with no secondary tie-break.
 */
export function compareWallRatio(
  allyHp: number,
  allyMax: number,
  enemyHp: number,
  enemyMax: number,
): "ally_win" | "enemy_win" | "draw" {
  for (const value of [allyHp, allyMax, enemyHp, enemyMax]) {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new RangeError("wall hp values must be non-negative safe integers");
    }
  }
  if (allyMax <= 0 || enemyMax <= 0) {
    throw new RangeError("wall max hp must be > 0");
  }
  const left = Math.max(0, allyHp) * enemyMax;
  const right = Math.max(0, enemyHp) * allyMax;
  if (!Number.isSafeInteger(left) || !Number.isSafeInteger(right)) {
    throw new RangeError("wall ratio cross multiplication overflowed safe integers");
  }
  if (left > right) return "ally_win";
  if (left < right) return "enemy_win";
  return "draw";
}
