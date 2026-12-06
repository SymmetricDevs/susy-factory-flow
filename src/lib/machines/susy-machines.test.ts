import { describe, expect, it } from "vitest";
import { getMachineBehaviour, OVERCLOCK } from "./machine-table";
import { getMachineParallelMultiplier } from "@/lib/solver/machine-effects";
import { getOverclockedRecipeStats } from "@/lib/solver/overclock";
import { getNodePowerReport } from "@/lib/solver/power-report";
import type { FactoryNode, Recipe } from "@/lib/model/types";

function recipeFor(machineType: string, minimumTier: Recipe["minimumTier"], eut: number, durationTicks = 200): Recipe {
  return {
    id: `test:${machineType}`,
    name: machineType,
    machineType,
    minimumTier,
    durationTicks,
    eut,
    inputs: [],
    outputs: [],
    machineHandlers: [
      {
        id: `multi:${machineType.toLowerCase()}`,
        label: machineType,
        machineType,
        kind: "multiblock",
        minimumTier,
      },
    ],
  } as unknown as Recipe;
}

describe("SuSy, GTCEu, and GCYM verified machines", () => {
  it("gives all verified SuSy perfect overclockers 4x speed and 4x EU/t", () => {
    const perfectMachines = [
      "Coking Tower",
      "Electrolytic Cell",
      "Fluidized Bed Reactor",
      "Multi Stage Flash Distiller",
      "Blender",
      "Clarifier",
      "Froth Flotation Tank",
      "Scrap Recycler",
      "Mining Drill",
      "Large Chemical Reactor",
    ];
    for (const machineType of perfectMachines) {
      expect(getMachineBehaviour(machineType)?.overclock).toEqual(OVERCLOCK.perfect());

      const recipe = recipeFor(machineType, "LV", 30, 160);
      const stats = getOverclockedRecipeStats(recipe, { overclockTier: "HV" });
      expect(stats.overclockSteps).toBe(2);
      expect(stats.perfectOverclockSteps).toBe(2);
      // Two perfect steps quarter duration twice: 160 / 16 = 10 ticks.
      expect(stats.durationTicks).toBe(10);
      expect(stats.eut).toBe(30 * 16);
    }
  });

  it("models Large Fluid Pump as both 256 parallels and perfect overclocking", () => {
    expect(getMachineBehaviour("Large Fluid Pump")?.overclock).toEqual(OVERCLOCK.perfect());
    const pump = recipeFor("Large Fluid Pump", "LV", 30, 160);
    // Parallels spend the EU pool first; UV (524,288 EU/t) covers 256 * 30 = 7,680 EU/t
    // with > 64x headroom -> 3 perfect overclocks (160 / 4^3 = 2.5 -> 2 ticks).
    expect(getMachineParallelMultiplier(pump, { overclockTier: "UV" })).toBe(256);
    const stats = getOverclockedRecipeStats(pump, { overclockTier: "UV" });
    expect(stats.perfectOverclockSteps).toBeGreaterThan(0);
    expect(stats.overclockSteps).toBe(stats.perfectOverclockSteps);
  });

  it("models SuSy pure-parallel multiblocks without multiplying EU/t or power-capping parallels", () => {
    const cases: Array<[string, number]> = [
      ["Arc Furnace Complex", 256],
      ["Metallurgical Converter", 64],
      ["Injection Molder", 16],
    ];
    for (const [machineType, expectedParallels] of cases) {
      const recipe = recipeFor(machineType, "LV", 30, 200);
      const node: Pick<FactoryNode, "overclockTier" | "machineCount" | "parallel"> = {
        overclockTier: "HV",
        machineCount: 1,
        parallel: 1,
      };
      expect(getMachineParallelMultiplier(recipe, node)).toBe(expectedParallels);

      const stats = getOverclockedRecipeStats(recipe, node);
      // 30 -> HV (512 EU/t): 2 normal overclocks (EU headroom is NOT drained by 256x parallels).
      expect(stats.overclockSteps).toBe(2);
      expect(stats.perfectOverclockSteps).toBe(0);
      expect(stats.durationTicks).toBe(50);
      expect(stats.eut).toBe(30 * 16);

      const power = getNodePowerReport(recipe, node);
      expect(power.drawEuT).toBe(30 * 16);
    }
  });

  it("models SuSy fixed-parallel multiblocks and caps by available power", () => {
    const fixedCases: Array<[string, number]> = [
      ["Attrition Scrubber", 32],
      ["Ball Mill", 32],
      ["Eccentric Roll Crusher", 32],
      ["Industrial Sifter", 16],
      ["Mixer Settler", 16],
      ["Mixer Settler V2", 16],
    ];
    for (const [machineType, parallels] of fixedCases) {
      const recipe = recipeFor(machineType, "LV", 30, 200);
      expect(getMachineParallelMultiplier(recipe, { overclockTier: "IV" })).toBe(parallels);
    }
  });

  it("models SuSy & GTCEu steam multiblocks with 8 parallels, no overclock, and 1.5x duration", () => {
    for (const machineType of ["Large Steam Hammer", "Log Washer", "Steam Oven"]) {
      const recipe = recipeFor(machineType, "LV", 16, 100);
      const node = { overclockTier: "IV" as const };
      expect(getMachineParallelMultiplier(recipe, node)).toBe(8);
      const stats = getOverclockedRecipeStats(recipe, node);
      expect(stats.overclockSteps).toBe(0);
      expect(stats.durationTicks).toBe(150);
    }
  });

  it("models SuSy no-energy and primitive multiblocks without overclocking", () => {
    for (const machineType of [
      "Condenser",
      "Heat Exchanger",
      "Reverberatory Furnace",
      "Primitive Smelter",
      "Coagulation Tank",
      "Cupola Furnace",
      "Heat Radiator",
    ]) {
      const recipe = recipeFor(machineType, "ULV", 0, 120);
      const stats = getOverclockedRecipeStats(recipe, { overclockTier: "EV" });
      expect(stats.overclockSteps).toBe(0);
      expect(stats.durationTicks).toBe(120);
    }
  });

  it("supports GCYM Parallel Control Hatch tiers 1 / 4 / 16 / 64 / 256", () => {
    const macerator = recipeFor("Large Maceration Tower", "LV", 8, 200);
    expect(getMachineParallelMultiplier(macerator, { overclockTier: "ZPM" })).toBe(1);
    expect(
      getMachineParallelMultiplier(macerator, {
        overclockTier: "ZPM",
        machineConfigTiers: { parallelHatch: "4" },
      }),
    ).toBe(4);
    expect(
      getMachineParallelMultiplier(macerator, {
        overclockTier: "ZPM",
        machineConfigTiers: { parallelHatch: "256" },
      }),
    ).toBe(256);

    // Default Rotary Hearth Furnace still uses heat OC.
    const rhf = getMachineBehaviour("Rotary Hearth Furnace");
    expect(rhf?.overclock).toBe("heat");
  });
});
