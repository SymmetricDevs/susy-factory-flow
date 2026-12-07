import { describe, expect, it } from "vitest";
import { PROJECT_SCHEMA_VERSION, type FactoryProject } from "@/lib/model/types";
import { calculateThroughput } from "@/lib/solver/throughput";
import { closeBoundaries } from "@/lib/solver/close-boundaries";
import { buildPowerRecipe } from "./power-recipe";

describe("SuSy / GTCEu power chains through the LP solver", () => {
  it("carries Large Bronze Boiler -> Large Steam Turbine at exact steam and EU/t rates", () => {
    const boilerSettings = { fuel: "coke", throttle: "100", water: "distilled" };
    const turbineSettings = { rotor: "tungstensteel" };

    const rBoiler = buildPowerRecipe("large-bronze-boiler", boilerSettings, "p:boiler")!;
    const rTurbine = buildPowerRecipe("large-steam-turbine", turbineSettings, "p:turbine")!;

    expect(rBoiler).toBeDefined();
    expect(rTurbine).toBeDefined();
    expect(rBoiler.outputs.find((o) => o.id === "steam")?.amount).toBeCloseTo(16_000, 1);

    const project = {
      schemaVersion: PROJECT_SCHEMA_VERSION,
      id: "power-chain-steam",
      name: "Boiler to Steam Turbine",
      recipes: [rBoiler, rTurbine],
      nodes: [
        {
          id: "n-boiler",
          recipeId: rBoiler.id,
          machineCount: 7,
          parallel: 1,
          overclockTier: "LV",
          machineConfigTiers: boilerSettings,
          enabled: true,
          position: { x: 0, y: 0 },
        },
        {
          id: "n-turbine",
          recipeId: rTurbine.id,
          machineCount: 1,
          parallel: 1,
          overclockTier: "HV",
          machineConfigTiers: turbineSettings,
          enabled: true,
          position: { x: 300, y: 0 },
        },
      ],
      edges: [
        {
          id: "e-steam",
          source: "n-boiler",
          target: "n-turbine",
          resourceKind: "fluid",
          resourceId: "steam",
        },
      ],
      fuelProfiles: [],
    } as unknown as FactoryProject;

    const result = calculateThroughput(
      closeBoundaries(project, { inputs: "all", outputs: "all" }),
      { generatedAt: "fixed" },
    );
    const turbine = result.nodes["n-turbine"];
    expect(turbine.utilization).toBeCloseTo(1);
    expect(turbine.outputs["power:eu"]?.amountPerSecond).toBeCloseTo(2048 * 20);
    expect(result.edges["e-steam"].transferredPerSecond).toBeCloseTo(102_400, 0);
  });

  it("carries Fusion Reactor -> Large Plasma Turbine for Helium Plasma", () => {
    const fusionSettings = { mark: "mk1", plasma: "plasma.helium", mode: "plasma" };
    const turbineSettings = { plasma: "plasma.helium", rotor: "tungstensteel" };

    const rFusion = buildPowerRecipe("fusion-reactor", fusionSettings, "p:fusion")!;
    const rTurbine = buildPowerRecipe("large-plasma-turbine", turbineSettings, "p:pturb")!;

    expect(rFusion.power?.euPerTick).toBe(-4096);
    expect(rFusion.outputs.find((o) => o.id === "plasma.helium")?.amount).toBeCloseTo(156.25, 4);
    expect(rTurbine.inputs.find((i) => i.id === "plasma.helium")).toBeDefined();

    const project = {
      schemaVersion: PROJECT_SCHEMA_VERSION,
      id: "power-chain-fusion",
      name: "Fusion to Plasma Turbine",
      recipes: [rFusion, rTurbine],
      nodes: [
        {
          id: "n-fusion",
          recipeId: rFusion.id,
          machineCount: 1,
          parallel: 1,
          overclockTier: "LuV",
          machineConfigTiers: fusionSettings,
          enabled: true,
          position: { x: 0, y: 0 },
        },
        {
          id: "n-pturb",
          recipeId: rTurbine.id,
          machineCount: 1,
          parallel: 1,
          overclockTier: "LuV",
          machineConfigTiers: turbineSettings,
          enabled: true,
          position: { x: 300, y: 0 },
        },
      ],
      edges: [
        {
          id: "e-plasma",
          source: "n-fusion",
          target: "n-pturb",
          resourceKind: "fluid",
          resourceId: "plasma.helium",
        },
      ],
      fuelProfiles: [],
    } as unknown as FactoryProject;

    const result = calculateThroughput(
      closeBoundaries(project, { inputs: "all", outputs: "all" }),
      { generatedAt: "fixed" },
    );
    expect(result.nodes["n-pturb"].utilization).toBeCloseTo(1);
    expect(result.nodes["n-pturb"].outputs["power:eu"]?.amountPerSecond).toBeCloseTo(16384 * 20);
    expect(result.edges["e-plasma"].transferredPerSecond).toBeCloseTo(10 / 3, 2);
  });
});
