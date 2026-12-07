import { describe, expect, it } from "vitest";
import {
  getMachineBehaviour,
  getMachineTableControls,
  HEAT_OVERCLOCK,
  machineTableControlResourceIds,
  machineTableNames,
  normalizeMachineName,
  OVERCLOCK,
  resolveOverclockSpec,
} from "./machine-table";
import {
  buildMachineContext,
  getMachineDurationMultiplier,
  getMachineEutMultiplier,
  getMachineParallelMultiplier,
  getMachineStructuralParallels,
} from "@/lib/solver/machine-effects";
import {
  getRecipeCoilTierControl,
  getRecipeMachineConfigTierControls,
} from "@/lib/model/recipe-rules";
import type { Recipe } from "@/lib/model/types";
import { getHeatOverclockStats } from "@/lib/solver/heat";

describe("curated SuSy / GTCEu / GCYM machine table", () => {
  it("resolves primary machine names and aliases case-insensitively", () => {
    expect(getMachineBehaviour("Blast Furnace")?.overclock).toBe(HEAT_OVERCLOCK);
    expect(getMachineBehaviour("Electric Blast Furnace")?.overclock).toBe(HEAT_OVERCLOCK);
    expect(getMachineBehaviour("Large Chemical Reactor")?.overclock).toEqual(OVERCLOCK.perfect());
    expect(getMachineBehaviour("Oil Cracker")?.overclock).toEqual(OVERCLOCK.normal());
    expect(getMachineBehaviour("Cracker")?.overclock).toEqual(OVERCLOCK.normal());
    expect(getMachineBehaviour("Multi Stage Flash Distiller")?.overclock).toEqual(
      OVERCLOCK.perfect(),
    );
    expect(getMachineBehaviour("Multi Stage Flash Distillation")?.overclock).toEqual(
      OVERCLOCK.perfect(),
    );
    expect(normalizeMachineName("  Rotary Kiln (Old) ")).toBe("rotary kiln old");
  });

  it("exposes all 8 GTCEu/SuSy coil tiers on the Electric Blast Furnace", () => {
    const coilControl = getMachineTableControls("Electric Blast Furnace").find(
      (control) => control.id === "heatingCoil",
    );
    expect(coilControl?.tiers.map((tier) => tier.key)).toEqual([
      "cupronickel",
      "kanthal",
      "nichrome",
      "rtm_alloy",
      "hss_g",
      "naquadah",
      "trinium",
      "tritanium",
    ]);
    expect(coilControl?.minimumHeatFromSpecialValue).toBe(true);
    expect(machineTableControlResourceIds()).toContain("gregtech:wire_coil@7");
  });

  it("applies EBF coil heat to perfect overclocks and EU discount", () => {
    const ebf = {
      machineType: "Electric Blast Furnace",
      minimumTier: "MV",
      durationTicks: 1000,
      eut: 120,
      nei: { additionalInfo: ["Special value: 0"] },
      machineConfigControls: [],
    } as unknown as Recipe;

    const outcomes = ["cupronickel", "kanthal", "nichrome"].map((coilTier) =>
      getHeatOverclockStats(ebf, { coilTier }, "MV", 4),
    );
    expect(outcomes.map((stats) => stats.heatOverclockSteps)).toEqual([1, 1, 2]);
    expect(outcomes.map((stats) => stats.heatDiscountMultiplier)).toEqual([
      0.95 ** 2,
      0.95 ** 3,
      0.95 ** 4,
    ]);
  });

  it("gates EBF recipes above the selected coil and voltage heat", () => {
    const behaviour = getMachineBehaviour("Electric Blast Furnace")!;

    expect(
      behaviour.recipeGate?.({
        tier: (id) => (id === "heatingCoil" ? 2 : 0),
        value: () => 0,
        voltageTier: 2,
        recipeSpecialValue: 3700,
      }),
    ).toContain("requires 3700 K");
    expect(
      behaviour.recipeGate?.({
        tier: (id) => (id === "heatingCoil" ? 2 : 0),
        value: () => 0,
        voltageTier: 2,
        recipeSpecialValue: 3500,
      }),
    ).toBeUndefined();
  });

  it("applies GTCEu Pyrolyse Oven speed scaling (0.75x on cupronickel, (tier+1)*0.5 above)", () => {
    const pyrolyse = {
      machineType: "Pyrolyse Oven",
      minimumTier: "MV",
      eut: 120,
      machineConfigControls: [],
    } as unknown as Recipe;

    for (const [coilTier, expectedDuration] of [
      ["cupronickel", 1 / 0.75],
      ["kanthal", 1],
      ["nichrome", 1 / 1.5],
      ["rtm_alloy", 0.5],
    ] as const) {
      const node = { overclockTier: "MV", coilTier };
      expect(getMachineDurationMultiplier(pyrolyse, node)).toBeCloseTo(expectedDuration, 10);
      expect(getMachineEutMultiplier(pyrolyse, node)).toBe(1);
    }
  });

  it("applies GTCEu Oil Cracker EU discount (-10% per coil tier above cupronickel, floor 50%)", () => {
    const cracker = {
      machineType: "Oil Cracker",
      minimumTier: "HV",
      eut: 480,
      machineConfigControls: [],
    } as unknown as Recipe;

    for (const [coilTier, expectedPower] of [
      ["cupronickel", 1],
      ["kanthal", 0.9],
      ["nichrome", 0.8],
      ["rtm_alloy", 0.7],
      ["hss_g", 0.6],
      ["naquadah", 0.5],
      ["tritanium", 0.5],
    ] as const) {
      expect(getMachineEutMultiplier(cracker, { overclockTier: "HV", coilTier })).toBeCloseTo(
        expectedPower,
        10,
      );
    }
  });

  it("scales GTCEu Multi Smelter parallels from 32 and doubles per coil tier", () => {
    const smelter = {
      machineType: "Multi Smelter",
      minimumTier: "LV",
      eut: 4,
      machineConfigControls: [],
    } as unknown as Recipe;

    expect(getMachineParallelMultiplier(smelter, { overclockTier: "IV", coilTier: "cupronickel" })).toBe(32);
    expect(getMachineParallelMultiplier(smelter, { overclockTier: "IV", coilTier: "kanthal" })).toBe(64);
    expect(getMachineParallelMultiplier(smelter, { overclockTier: "IV", coilTier: "nichrome" })).toBe(128);
  });

  it("models GTCEu/SuSy steam multiblocks with 8 parallels, 1.5x duration, no overclock", () => {
    for (const machineType of ["Steam Grinder", "Steam Oven", "Large Steam Hammer", "Log Washer"]) {
      const recipe = {
        machineType,
        minimumTier: "LV",
        eut: 2,
        durationTicks: 100,
        machineConfigControls: [],
      } as unknown as Recipe;

      expect(getMachineParallelMultiplier(recipe, {})).toBe(8);
      expect(getMachineDurationMultiplier(recipe, {})).toBeCloseTo(1.5, 10);
      expect(resolveOverclockSpec(getMachineBehaviour(machineType), buildMachineContext(recipe, {}))).toEqual(
        OVERCLOCK.none(),
      );
    }
  });

  it("marks SuSy pureParallel machines cleanly for parallel scaling", () => {
    const converter = {
      machineType: "Metallurgical Converter",
      minimumTier: "MV",
      eut: 120,
      machineConfigControls: [],
    } as unknown as Recipe;

    expect(getMachineBehaviour("Metallurgical Converter")?.pureParallel).toBe(true);
    expect(getMachineStructuralParallels(converter, {})).toBe(64);
    expect(getMachineStructuralParallels({ ...converter, machineType: "Arc Furnace Complex" }, {})).toBe(
      256,
    );
  });

  it("hides bogus heatingCoil control on Large Chemical Reactor while preserving GCYM parallel hatches", () => {
    const lcr = {
      machineType: "Large Chemical Reactor",
      minimumTier: "HV",
      eut: 480,
      machineConfigControls: [
        {
          id: "heatingCoil",
          label: "Heating Coil",
          minimumKey: "cupronickel",
          tiers: [{ key: "cupronickel", label: "Cupronickel", heat: 1800, resource: { kind: "item", id: "x", amount: 1 } }],
        },
      ],
    } as unknown as Recipe;

    expect(getRecipeCoilTierControl(lcr, {})).toBeUndefined();
    expect(getRecipeMachineConfigTierControls(lcr, {})).toEqual([]);

    const macerator = {
      machineType: "Large Maceration Tower",
      minimumTier: "IV",
      eut: 1920,
      machineConfigControls: [],
    } as unknown as Recipe;
    expect(
      getMachineStructuralParallels(macerator, { machineConfigTiers: { parallelHatch: "64" } }),
    ).toBe(64);
  });

  it("excludes legacy out-of-pack machines from the table", () => {
    const names = new Set(machineTableNames());
    for (const removed of [
      "Volcanus",
      "Mega Blast Furnace",
      "Exothermic Hearth",
      "Industrial Arc Furnace",
      "Dangote Distillus",
      "Spinmatron-2737",
      "Extreme Entity Crusher",
      "Steam Hearth",
      "Steam Squasher",
      "Circuit Assembly Line",
    ]) {
      expect(names.has(removed)).toBe(false);
      expect(getMachineBehaviour(removed)).toBeUndefined();
    }
  });
});
