import runtimeConfig from "../../config/runtime.json";
import manifest from "../../config/generated/manifest.json";
import unconfirmed from "../../config/generated/unconfirmed.json";
import barracks from "../../config/generated/tables/barracks.json";
import characters from "../../config/generated/tables/characters.json";
import dropsUnlocks from "../../config/generated/tables/drops_unlocks.json";
import economyParams from "../../config/generated/tables/economy_params.json";
import equipment from "../../config/generated/tables/equipment.json";
import formationSlots from "../../config/generated/tables/formation_slots.json";
import formations from "../../config/generated/tables/formations.json";
import generals from "../../config/generated/tables/generals.json";
import hexGrid from "../../config/generated/tables/hex_grid.json";
import map from "../../config/generated/tables/map.json";
import modeParams from "../../config/generated/tables/mode_params.json";
import nameRecipes from "../../config/generated/tables/name_recipes.json";
import occupancy from "../../config/generated/tables/occupancy.json";
import pathfinding from "../../config/generated/tables/pathfinding.json";
import techs from "../../config/generated/tables/techs.json";
import units from "../../config/generated/tables/units.json";
import unitTraits from "../../config/generated/tables/unit_traits.json";
import unitProgression from "../../config/generated/tables/unit_progression.json";
import generalProgression from "../../config/generated/tables/general_progression.json";
import equipmentEffects from "../../config/generated/tables/equipment_effects.json";
import generalSkills from "../../config/generated/tables/general_skills.json";
import generalSkillEffects from "../../config/generated/tables/general_skill_effects.json";
import battleModifiers from "../../config/generated/tables/battle_modifiers.json";
import acceptanceMetrics from "../../config/generated/tables/acceptance_metrics.json";
import aiParams from "../../config/generated/tables/ai_params.json";
import { validateLoadedConfig } from "./runtime.ts";

export type RuntimeTables = Readonly<
  Record<string, readonly Record<string, unknown>[]>
>;

export type LoadedTablesResult =
  | {
      readonly ok: true;
      readonly configVersion: string;
      readonly tables: RuntimeTables;
    }
  | {
      readonly ok: false;
      readonly message: string;
    };

export function loadValidatedTables(): LoadedTablesResult {
  const result = validateLoadedConfig({
    runtime: runtimeConfig,
    manifest,
    unconfirmed,
    expectedConfigVersion: runtimeConfig.configVersion,
    tables: {
      units,
      characters,
      generals,
      name_recipes: nameRecipes,
      formations,
      formation_slots: formationSlots,
      equipment,
      techs,
      drops_unlocks: dropsUnlocks,
      economy_params: economyParams,
      mode_params: modeParams,
      hex_grid: hexGrid,
      occupancy,
      pathfinding,
      barracks,
      map,
      ai_params: aiParams,
      acceptance_metrics: acceptanceMetrics,
      battle_modifiers: battleModifiers,
      general_skill_effects: generalSkillEffects,
      general_skills: generalSkills,
      equipment_effects: equipmentEffects,
      general_progression: generalProgression,
      unit_progression: unitProgression,
      unit_traits: unitTraits,
    },
  });
  if (!result.ok) {
    return Object.freeze({
      ok: false as const,
      message: `${result.code}: ${result.message}`,
    });
  }
  return Object.freeze({
    ok: true as const,
    configVersion: result.value.configVersion,
    tables: result.value.tables,
  });
}
