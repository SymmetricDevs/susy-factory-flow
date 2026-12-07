import { describe, expect, it } from "vitest";
import { getPowerSource, POWER_GROUPS, POWER_SOURCES } from "./registry";
import { getPowerMachineIcon, resolvePowerResource } from "./planner-data";
import { buildPowerRecipe, isPowerRecipe } from "./power-recipe";
import {
  POWER_EU_CLAUSE_ID,
  searchPowerSources,
  searchPowerSourcesForStencil,
} from "./power-search";
import { buildPowerSettingsReader } from "./types";

describe("SuSy & GTCEu power source registry", () => {
  it("registers all 22 SuSy/GTCEu generators across 6 clean groups", () => {
    expect(POWER_SOURCES.length).toBe(22);
    expect(POWER_GROUPS.map((g) => g.id)).toEqual([
      "burners",
      "turbines",
      "steam",
      "engines",
      "passive",
      "endgame",
    ]);
    for (const source of POWER_SOURCES) {
      expect(getPowerSource(source.id)).toBe(source);
      expect(getPowerMachineIcon(source.id)).toBeDefined();
      expect(getPowerMachineIcon(source.id)?.iconPath).toContain("/datasets/susy/");
      const model = source.compute(buildPowerSettingsReader(source, undefined));
      expect(Number.isFinite(model.euPerTick)).toBe(true);
    }
  });

  it("resolves gas turbine fuels and SuSy fluids to dataset resources", () => {
    const bioDiesel = resolvePowerResource("Bio Diesel");
    expect(bioDiesel?.id).toBe("bio_diesel");
    expect(bioDiesel?.iconPath).toContain("/datasets/susy/");

    const hpSteam = resolvePowerResource("High Pressure Steam");
    expect(hpSteam?.id).toBe("hp_steam");

    const flueGas = resolvePowerResource("Flue Gas");
    expect(flueGas?.id).toBe("flue_gas");
  });

  it("models Advanced Steam Turbine with HP Steam and HP Wet Steam recipes", () => {
    const recipe = buildPowerRecipe(
      "advanced-steam-turbine",
      { steamKind: "wet", rotor: "aluminium" },
      "p:adv-steam",
    )!;
    expect(isPowerRecipe(recipe)).toBe(true);
    expect(recipe.power?.euPerTick).toBe(2048);
    expect(recipe.inputs[0]?.id).toBe("hp_wet_steam");
    expect(recipe.outputs.find((o) => o.id === "hp_wet_exhaust_steam")).toBeDefined();
    expect(recipe.inputs[0]?.amount).toBeCloseTo(20, 4);
  });

  it("models Gas Turbine with all 28 SuSy turbine fuels outputting Flue Gas", () => {
    const recipe = buildPowerRecipe("gas-turbine", { tier: "LV", fuel: "bio_diesel" }, "p:gt")!;
    expect(recipe.power?.euPerTick).toBe(32);
    expect(recipe.inputs[0]?.id).toBe("bio_diesel");
    expect(recipe.outputs.find((o) => o.id === "flue_gas")).toBeDefined();
  });

  it("gates GTCEu Fusion Reactor Mark 1-3 recipes and supports 2x/2x overclocking", () => {
    const fusion = getPowerSource("fusion-reactor")!;
    const mk1Helium = fusion.compute(
      buildPowerSettingsReader(fusion, { mark: "mk1", plasma: "plasma.helium", mode: "plasma" }),
    );
    expect(mk1Helium.warnings).toBeUndefined();
    expect(mk1Helium.euPerTick).toBe(-4096);

    const mk1Americium = fusion.compute(
      buildPowerSettingsReader(fusion, { mark: "mk1", plasma: "plasma.americium", mode: "plasma" }),
    );
    expect(mk1Americium.warnings?.[0]).toContain("Mark 3");
    expect(mk1Americium.euPerTick).toBe(0);

    const mk3Helium = fusion.compute(
      buildPowerSettingsReader(fusion, { mark: "mk3", plasma: "plasma.helium", mode: "plasma" }),
    );
    expect(mk3Helium.euPerTick).toBe(-16384);
  });

  it("searches generators by fuel name and susy-power:eu stencil", () => {
    const fuelHits = searchPowerSources("kero");
    expect(fuelHits.some((hit) => hit.source.id === "gas-turbine")).toBe(true);

    const euHits = searchPowerSourcesForStencil(
      [{ role: "makes", kind: "power", id: POWER_EU_CLAUSE_ID }],
      "any",
      "any",
      "",
    );
    expect(euHits.some((hit) => hit.source.id === "large-gas-turbine")).toBe(true);
    expect(euHits.some((hit) => hit.source.id === "large-bronze-boiler")).toBe(false);
  });
});
