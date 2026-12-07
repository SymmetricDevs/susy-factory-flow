import { describe, expect, it } from "vitest";
import { getOverclockedRecipeStats } from "./overclock";
import { getMachineParallelMultiplier } from "./machine-effects";
import type { MachineConfigControl } from "@/lib/model/types";

const TICKS_PER_SECOND = 20;

/** Coil blocks that only carry a heat capacity: the blast furnace family. */
function heatCoilControl(): MachineConfigControl {
  return {
    id: "heatingCoil",
    label: "Heating Coil",
    minimumKey: "cupronickel",
    tiers: [
      { key: "cupronickel", label: "Cupronickel", heat: 1801, resource: coilResource() },
      { key: "naquadah", label: "Naquadah", heat: 7201, resource: coilResource() },
    ],
  };
}

/** Coil blocks that buy speed and carry a heat capacity only incidentally. */
function speedCoilControl(): MachineConfigControl {
  return {
    id: "heatingCoil",
    label: "Heating Coil",
    minimumKey: "cupronickel",
    defaultKey: "kanthal",
    tiers: [
      {
        key: "cupronickel",
        label: "Cupronickel",
        heat: 1801,
        durationMultiplier: 2,
        resource: coilResource(),
      },
      {
        key: "kanthal",
        label: "Kanthal",
        heat: 2701,
        durationMultiplier: 1,
        resource: coilResource(),
      },
      {
        key: "nichrome",
        label: "Nichrome",
        heat: 3601,
        durationMultiplier: 2 / 3,
        resource: coilResource(),
      },
      {
        key: "tpv",
        label: "TPV-Alloy",
        heat: 4501,
        durationMultiplier: 0.5,
        resource: coilResource(),
      },
    ],
  };
}

function pipeCasingControl(): MachineConfigControl {
  return {
    id: "pipeCasing",
    label: "Pipe Casing",
    minimumKey: "bronze",
    tiers: [
      { key: "bronze", label: "Bronze", parallelMultiplier: 2, resource: coilResource() },
      { key: "steel", label: "Steel", parallelMultiplier: 4, resource: coilResource() },
      { key: "titanium", label: "Titanium", parallelMultiplier: 6, resource: coilResource() },
    ],
  };
}

function coilResource() {
  return { kind: "item" as const, id: "gregtech:gt.blockcasings5", amount: 1, consumed: false };
}

/**
 * Nitrobenzene in the ExxonMobil Chemical Plant, exactly as the dataset carries
 * it: 5000 L out of 5000 L benzene every 600 ticks at 480 EU/t, gated to HV by
 * titanium machine casings. "Special value: 4" is that casing tier, not heat.
 */
const NITROBENZENE = {
  machineType: "Chemical Plant",
  minimumTier: "HV",
  durationTicks: 600,
  eut: 480,
  nei: { additionalInfo: ["Special value: 4"] },
  machineConfigControls: [pipeCasingControl(), speedCoilControl()],
};

describe("GT overclocking", () => {
  it("treats MAX as a real tier: GTValues.V[14], one overclock step past OpV", () => {
    const stats = getOverclockedRecipeStats(
      {
        minimumTier: "MV",
        durationTicks: 80,
        eut: 120,
        machineType: "Alloy Blast Smelter",
      },
      {
        overclockTier: "MAX",
      },
    );

    expect(stats.tier).toBe("MAX");
    expect(stats.overclockSteps).toBe(12);
    expect(stats.eut).toBe(120 * 4 ** 12);
  });

  it("spends the voltage budget on parallels before overclocks", () => {
    const node = {
      overclockTier: "IV",
      coilTier: "tpv",
      machineConfigTiers: { pipeCasing: "titanium" },
    };
    const stats = getOverclockedRecipeStats(NITROBENZENE, node);
    const parallels = getMachineParallelMultiplier(NITROBENZENE, node);

    // Six parallels of a 480 EU/t recipe already draw 2880 EU/t, which fills an
    // IV hatch. No headroom is left, so the recipe never overclocks.
    expect(parallels).toBe(6);
    expect(stats.overclockSteps).toBe(0);
    expect(stats.eut).toBe(480);
    // TPV-Alloy coils run the chem plant at 200% speed: 600 ticks becomes 300.
    expect(stats.durationTicks).toBe(300);

    const nitrobenzenePerSecond = (5000 * parallels * TICKS_PER_SECOND) / stats.durationTicks;
    expect(nitrobenzenePerSecond).toBe(2000);
  });

  it("buys an overclock once the hatch can carry the parallels and the step", () => {
    const stats = getOverclockedRecipeStats(NITROBENZENE, {
      overclockTier: "LuV",
      coilTier: "tpv",
      machineConfigTiers: { pipeCasing: "titanium" },
    });

    // 2880 EU/t of parallels leaves room for one 4x step inside LuV's 32768.
    expect(stats.overclockSteps).toBe(1);
    expect(stats.durationTicks).toBe(150);
    expect(stats.eut).toBe(480 * 4);
  });

  it("limits parallels to what the energy hatch can actually pay for", () => {
    const node = {
      overclockTier: "HV",
      coilTier: "tpv",
      machineConfigTiers: { pipeCasing: "titanium" },
    };

    // An HV hatch carries 512 EU/t, so it can only power one 480 EU/t parallel
    // of the six the titanium pipe casings offer.
    expect(getMachineParallelMultiplier(NITROBENZENE, node)).toBe(1);
    expect(getOverclockedRecipeStats(NITROBENZENE, node).overclockSteps).toBe(0);
  });

  it("does not grant heat overclocks to coils that buy speed instead of heat", () => {
    const stats = getOverclockedRecipeStats(
      {
        machineType: "Pyrolyse Oven",
        minimumTier: "MV",
        durationTicks: 1280,
        eut: 96,
        nei: { additionalInfo: ["Special value: 0"] },
        machineConfigControls: [speedCoilControl()],
      },
      { overclockTier: "EV", coilTier: "nichrome" },
    );

    // Two imperfect overclocks halve the duration twice; nichrome coils then
    // run the oven at 150% speed. A heat overclock would have quartered a step.
    expect(stats.overclockSteps).toBe(2);
    // 1280 ticks over four, then 150% coil speed, is 213.33; the game runs 213.
    expect(stats.durationTicks).toBe(Math.floor((1280 / 4) * (2 / 3)));
    expect(stats.eut).toBe(96 * 16);
  });

  it("does not grant heat overclocks to another machine running a blast furnace recipe", () => {
    const stats = getOverclockedRecipeStats(
      {
        machineType: "Distillation Tower",
        source: { recipeMap: "Blast Furnace" },
        minimumTier: "MV",
        durationTicks: 1000,
        eut: 120,
        nei: { additionalInfo: ["Special value: 1500"] },
        machineConfigControls: [heatCoilControl()],
      },
      { overclockTier: "HV", coilTier: "naquadah" },
    );

    expect(stats.overclockSteps).toBe(1);
    expect(stats.durationTicks).toBe(1000 / 2);
    expect(stats.eut).toBe(120 * 4);
    expect(stats.eut % 1).toBe(0);
  });

  it("truncates a fractional duration to whole ticks, which favours the player", () => {
    // 600 ticks at 200% coil speed is 300; five overclocks would be 9.375, and
    // the game runs that in 9.
    const stats = getOverclockedRecipeStats(NITROBENZENE, {
      overclockTier: "UV",
      coilTier: "tpv",
      machineConfigTiers: { pipeCasing: "titanium" },
    });

    expect(Number.isInteger(stats.durationTicks)).toBe(true);
    expect(stats.durationTicks).toBe(Math.floor(300 / 2 ** stats.overclockSteps));
  });

  it("lets a multiblock run under one tick, spending the rest on parallels", () => {
    // A one-tick recipe cannot go faster than the clock, so a multiblock turns
    // the leftover speed into parallels. Modelling it as a fractional duration
    // gives the same throughput, so the duration must not be floored at 1.
    const oneTick = {
      machineType: "Large Chemical Reactor",
      machineProfile: {
        machineType: "Large Chemical Reactor",
        minimumTier: "MV",
        kind: "multiblock" as const,
      },
      minimumTier: "MV",
      durationTicks: 1,
      eut: 120,
    };

    const stats = getOverclockedRecipeStats(oneTick, { overclockTier: "EV" });

    // Two perfect steps: 1 tick becomes a sixteenth of one.
    expect(stats.overclockSteps).toBe(2);
    expect(stats.durationTicks).toBeCloseTo(1 / 16, 10);
    expect(stats.eut).toBe(120 * 16);
  });

  it("holds a singleblock at one tick, where the leftover speed is lost", () => {
    const oneTick = {
      machineType: "Macerator",
      machineProfile: { machineType: "Macerator", minimumTier: "MV", kind: "single" as const },
      minimumTier: "MV",
      durationTicks: 1,
      eut: 120,
    };

    const stats = getOverclockedRecipeStats(oneTick, { overclockTier: "EV" });

    // The power is still drawn: a singleblock overclocks and wastes the speed.
    expect(stats.durationTicks).toBe(1);
    expect(stats.eut).toBe(120 * 16);
  });

  it("treats a machine it cannot identify as a singleblock", () => {
    const stats = getOverclockedRecipeStats(
      { machineType: "Some Unknown Machine", minimumTier: "MV", durationTicks: 1, eut: 120 },
      { overclockTier: "EV" },
    );

    expect(stats.durationTicks).toBe(1);
  });

  it("clamps a sub-LV recipe to 32 EU/t when counting overclocks", () => {
    // OverclockCalculator: max(ceil(recipePower), 32) - "Treat ULV as LV for
    // overclocking". A 2 EU/t recipe on an MV machine gets ONE step, measured
    // against 32 EU/t, not the two its own tier distance would suggest.
    const stats = getOverclockedRecipeStats(
      { minimumTier: "ULV", durationTicks: 300, eut: 2 },
      { overclockTier: "MV" },
    );

    expect(stats.overclockSteps).toBe(1);
    expect(stats.durationTicks).toBe(150);
    expect(stats.eut).toBe(8);
  });

  it("runs crafting recipes on the Auto Workbench: 2048 EU a craft, one per tick from EV", () => {
    // MTEElectricAutoWorkbench: every craft costs a flat 2048 EU and input is
    // capped at the tier's voltage, so the LV seed is 64 ticks at 32 EU/t and
    // each tier is a perfect step. Three steps reach the one-craft-per-tick
    // ceiling at EV; past that the game neither speeds up nor charges more.
    const crafting = {
      machineType: "Shaped Crafting",
      minimumTier: "NONE",
      durationTicks: 1,
      eut: 0,
      source: { recipeMap: "Shaped Crafting" },
    };

    for (const [tier, ticks, eut] of [
      ["LV", 64, 32],
      ["MV", 16, 128],
      ["HV", 4, 512],
      ["EV", 1, 2048],
      ["IV", 1, 2048],
      ["UV", 1, 2048],
    ] as const) {
      const stats = getOverclockedRecipeStats(crafting, { overclockTier: tier });

      expect([tier, stats.durationTicks, stats.eut]).toEqual([tier, ticks, eut]);
    }
  });

  it("bills the arc furnace family triple, on triple amps", () => {
    // The one basic-machine line registered with setMachineEUtMultiplier(3)
    // and setMachineAmperage(3). The written 30 EU/t really draws 90.
    const recipe = {
      machineType: "Arc Furnace",
      minimumTier: "LV" as const,
      durationTicks: 122,
      eut: 30,
    };

    // On an LV machine: 3 amps carry the 90 EU/t draw, but 96/90 buys no step.
    const atLv = getOverclockedRecipeStats(recipe, { overclockTier: "LV" });
    expect(atLv.overclockSteps).toBe(0);
    expect(atLv.durationTicks).toBe(122);
    expect(atLv.eut).toBe(90);

    // On MV: one step fits both the power ratio and the voltage-tier cap.
    const atMv = getOverclockedRecipeStats(recipe, { overclockTier: "MV" });
    expect(atMv.overclockSteps).toBe(1);
    expect(atMv.durationTicks).toBe(61);
    expect(atMv.eut).toBe(360);
  });

  it("lets the heat discount pay for extra parallels on the Rotary Hearth Furnace", () => {
    // ParallelHelper folds the heat discount into recipe EU/t before dividing
    // the hatch: 300 EU/t fits one parallel on HV (512 EU/t), while six
    // 5% discounts from naquadah coils bring it to ~220.5, fitting two.
    const parallels = getMachineParallelMultiplier(
      {
        machineType: "Rotary Hearth Furnace",
        minimumTier: "HV",
        eut: 300,
        specialValue: 1500,
        machineConfigControls: [heatCoilControl()],
      },
      { overclockTier: "HV", coilTier: "naquadah", machineConfigTiers: { parallelHatch: "16" } },
    );

    expect(parallels).toBe(2);
  });

  it("applies the available EBF coil tiers to heat overclocks and EU usage", () => {
    const stats = getOverclockedRecipeStats(
      {
        machineType: "Blast Furnace",
        minimumTier: "MV",
        durationTicks: 1000,
        eut: 120,
        nei: { additionalInfo: ["Special value: 1500"] },
        machineConfigControls: [heatCoilControl()],
      },
      { overclockTier: "EV", coilTier: "nichrome" },
    );

    // Nichrome plus the EV voltage bonus gives 3801 K. Against the 1500 K
    // recipe this buys one perfect and one normal step, with a 0.95^2 discount.
    expect(stats.overclockSteps).toBe(2);
    expect(stats.durationTicks).toBe(125);
    expect(stats.eut).toBeCloseTo(120 * 0.95 ** 2 * 16, 6);
  });
  it("rounds a sub-tick multiblock duration down to a natural fraction, like ParallelHelper", () => {
    // Oil Berry -> Heavy Oil: 10 ticks, 30 EU/t, in a Large Chemical Reactor
    // (perfect overclocks). In game, ParallelHelper multiplies the parallels by
    // ceil(1 / duration): 0.625 ticks runs two a tick, 0.15625 runs seven.
    const recipe = {
      minimumTier: "LV" as const,
      durationTicks: 10,
      eut: 30,
      machineType: "Large Chemical Reactor",
      machineProfile: {
        kind: "multiblock" as const,
        machineType: "Large Chemical Reactor",
        minimumTier: "LV" as const,
      },
    };
    const perTick = (tier: "LV" | "MV" | "HV" | "EV" | "IV") =>
      1 / getOverclockedRecipeStats(recipe, { overclockTier: tier }).durationTicks;

    expect(perTick("LV")).toBeCloseTo(0.1, 9);
    // 2.5 ticks truncates to 2.
    expect(perTick("MV")).toBeCloseTo(0.5, 9);
    // 0.625 ticks: two recipes a tick, not 1.6.
    expect(perTick("HV")).toBeCloseTo(2, 9);
    // 0.15625 ticks: seven a tick, not 6.4.
    expect(perTick("EV")).toBeCloseTo(7, 9);
    // 0.0390625 ticks: 26 a tick, not 25.6.
    expect(perTick("IV")).toBeCloseTo(26, 9);
  });

  it("floors a sub-tick singleblock at one tick", () => {
    const recipe = {
      minimumTier: "LV" as const,
      durationTicks: 10,
      eut: 30,
      machineType: "Chemical Reactor",
      machineProfile: { kind: "single" as const, machineType: "Chemical Reactor", minimumTier: "LV" as const },
      machineHandlers: [
        {
          id: "chemical-reactor",
          label: "Chemical Reactor",
          machineType: "Chemical Reactor",
          minimumTier: "LV" as const,
          kind: "single" as const,
        },
      ],
    };
    const ticks = (tier: "HV" | "EV" | "IV") =>
      getOverclockedRecipeStats(recipe, { overclockTier: tier, machineHandlerId: "chemical-reactor" })
        .durationTicks;
    expect(ticks("HV")).toBe(2);
    expect(ticks("EV")).toBe(1);
    expect(ticks("IV")).toBe(1);
  });
});
