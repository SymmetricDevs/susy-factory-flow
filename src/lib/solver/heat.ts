import {
  getRecipeCoilTierControl,
  getRecipeSpecialValue,
} from "@/lib/model/recipe-rules";
import { getMachineBehaviour } from "@/lib/machines/machine-table";
import { getVoltageTierIndex } from "@/lib/model/tiers";
import type { FactoryNode, MachineTier, Recipe } from "@/lib/model/types";

const VOLTAGE_TIER_INDEX_MV = 2;

type VoltageTier = Exclude<MachineTier, "DEMO">;
type HeatRecipeInput = Partial<
  Pick<Recipe, "machineType" | "source" | "nei" | "machineConfigControls" | "metadata">
>;

export interface HeatOverclockStats {
  heatOverclockSteps: number;
  regularOverclockSteps: number;
  heatDiscountMultiplier: number;
}

/**
 * The machines that overclock on heat, straight from their Java.
 *
 * Each one computes a machine heat and earns a perfect overclock per 1800 K
 * of excess over the recipe's requirement, plus a 5% EU/t discount per 900 K.
 *
 *   - Electric Blast Furnace and Rotary Hearth Furnace add 100 K per voltage
 *     tier above MV on top of the coil heat (`voltageBonus`).
 *
 * Other coil-bearing multiblocks use coils for speed (Pyrolyse Oven), EU
 * discounts (Oil Cracker), or parallels (Multi Smelter), while Large Chemical
 * Reactor ignores coil heat completely. The list is explicit because every
 * coil block carries a heat rating even when a machine does not read it.
 */
export function isHeatOverclockMachine(machineType: string | undefined): boolean {
  // Match the machine, never the recipe map: an Industrial Arc Furnace running
  // a blast furnace recipe overclocks on its electrodes, not on heat.
  return getMachineBehaviour(machineType)?.overclock === "heat";
}

export function getHeatOverclockStats(
  recipe: HeatRecipeInput,
  node: Pick<FactoryNode, "coilTier" | "machineConfigTiers" | "machineHandlerId">,
  tier: VoltageTier,
  overclockSteps: number,
  /**
   * The voltage-tier ordinal the +100 K bonus reads, which stacked hatches
   * can push above the hatch tier (`getTier` of the SUMMED hatch voltage).
   * Defaults to the tier's own ordinal.
   */
  voltageOrdinal?: number,
): HeatOverclockStats {
  const specialValue = getRecipeSpecialValue(recipe);
  const coilControl = recipe.machineType
    ? getRecipeCoilTierControl(
        {
          machineType: recipe.machineType,
          source: recipe.source,
          nei: recipe.nei,
          machineConfigControls: recipe.machineConfigControls,
        },
        node,
      )
    : undefined;
  // A requirement of zero is a real number, not a gap: dehydrator recipes are
  // low temperature and start from 0 K, so every coil clears them outright.
  // Only the machine list keeps this off machines with no heat mechanic; the
  // value itself is trusted whenever the machine is one that reads it.
  if (
    specialValue === undefined ||
    specialValue < 0 ||
    !coilControl?.current.heat ||
    !isHeatOverclockMachine(recipe.machineType)
  ) {
    return {
      heatOverclockSteps: 0,
      regularOverclockSteps: overclockSteps,
      heatDiscountMultiplier: 1,
    };
  }

  const heatConfig = getMachineBehaviour(recipe.machineType)?.heat;
  const coilHeat = coilControl.current.heat * (heatConfig?.coilHeatMultiplier ?? 1);
  // Only the blast furnaces and the Exothermic Hearth add 100 K per voltage
  // tier above MV; Volcanus and the Utupu-Tanuri read their coils raw.
  const effectiveOrdinal = voltageOrdinal ?? getVoltageTierIndex(tier);
  const machineHeat = heatConfig?.voltageBonus
    ? coilHeat + 100 * Math.max(0, effectiveOrdinal - VOLTAGE_TIER_INDEX_MV)
    : coilHeat;
  const heatExcess = Math.max(0, machineHeat - specialValue);
  const heatOverclockSteps = Math.min(overclockSteps, Math.floor(heatExcess / 1800));

  return {
    heatOverclockSteps,
    regularOverclockSteps: overclockSteps - heatOverclockSteps,
    heatDiscountMultiplier:
      heatConfig?.discount === false ? 1 : 0.95 ** Math.floor(heatExcess / 900),
  };
}

/**
 * The heat discount alone, for callers that need it before the overclock is
 * settled. The game folds it into the recipe's EU/t before parallels are paid
 * for (`ParallelHelper.determineParallel`), so a hot enough blast furnace fits
 * more parallels into the same hatch.
 */
export function getHeatDiscountMultiplier(
  recipe: HeatRecipeInput,
  node: Pick<FactoryNode, "coilTier" | "machineConfigTiers" | "machineHandlerId">,
  tier: VoltageTier,
  voltageOrdinal?: number,
): number {
  return getHeatOverclockStats(recipe, node, tier, 0, voltageOrdinal).heatDiscountMultiplier;
}
