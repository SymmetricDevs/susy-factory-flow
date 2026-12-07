import { describe, expect, it } from "vitest";
import {
  FUSION_MACHINES,
  getFusionMachine,
  getFusionRecipeMark,
  getFusionStartupEu,
} from "./fusion";
import type { FactoryNode, FactoryProject, Recipe } from "@/lib/model/types";
import { applyMachineHandlerToRecipe, getRecipeMachineHandlers } from "@/lib/model/recipe-rules";
import { getOverclockedRecipeStats } from "@/lib/solver/overclock";
import { getNodePowerReport } from "@/lib/solver/power-report";
import { getMachineParallelMultiplier } from "@/lib/solver/machine-effects";
import { selectRuntimeCalculationVariant } from "@/lib/solver/runtime-calculation";
import { getHandlerRecipeStats } from "@/components/flow/MachinePicker";
import { calculateThroughput } from "@/lib/solver/throughput";
import { getSharedMachineHandlers } from "@/lib/model/shared-machine";
import { normalizeLoadedProject } from "@/lib/model/project-normalize";

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-");

const helium: Recipe = {
  id: "helium",
  name: "Helium Plasma",
  machineType: "Fusion Reactor",
  minimumTier: "LuV",
  durationTicks: 16,
  eut: 4096,
  inputs: [
    { kind: "fluid", id: "deuterium", amount: 125 },
    { kind: "fluid", id: "tritium", amount: 125 },
  ],
  outputs: [{ kind: "fluid", id: "plasma.helium", amount: 125 }],
  metadata: { fusionEuToStart: 40_000_000 },
  machineHandlers: FUSION_MACHINES.map((m) => ({
    id: slug(m.name),
    label: m.name,
    machineType: m.name,
    kind: "multiblock",
    minimumTier: "LuV",
  })),
  runtimeCalculation: {
    status: "computed",
    oracleEligible: true,
    sourceKind: "gregtech-overclock-calculator",
    variants: [
      { id: "bad", label: "LuV", overclockTier: "LuV", durationTicks: 1, eut: 999999, parallel: 1 },
    ],
  },
};

const node = (i: number): FactoryNode => ({
  id: "fusion",
  recipeId: "helium",
  machineHandlerId: slug(FUSION_MACHINES[i].name),
  overclockTier: "LuV",
  machineCount: 1,
  parallel: 1,
  enabled: true,
  position: { x: 0, y: 0 },
});

describe("GTCEu Fusion Reactor Mark 1-3 rules", () => {
  it.each([
    [0, 156.25, 4096, 1, 0],
    [1, 312.5, 8192, 1, 1],
    [2, 625, 16384, 1, 2],
  ])("helium on controller %i: %s L/s, %s EU/t", (i, output, draw, parallels, steps) => {
    const n = node(i);
    const applied = applyMachineHandlerToRecipe(helium, n);
    const stats = getOverclockedRecipeStats(helium, n);
    expect(applied.machineProfile?.kind).toBe("multiblock");
    expect(getMachineParallelMultiplier(applied, n)).toBe(parallels);
    expect((125 * 20 * parallels) / stats.durationTicks).toBe(output);
    expect(getNodePowerReport(helium, n)).toMatchObject({
      state: "ok",
      drawEuT: draw,
      parallels,
      overclockSteps: steps,
      perfectOverclockSteps: steps,
    });
    expect(selectRuntimeCalculationVariant(applied, n)).toBeUndefined();
    expect(
      getHandlerRecipeStats(
        helium,
        getRecipeMachineHandlers(helium).find((h) => h.id === n.machineHandlerId)!,
      ),
    ).toMatchObject({ eut: draw });
    expect(
      getOverclockedRecipeStats(helium, {
        ...n,
        overclockTier: "UV",
        hatchVoltageTier: "ULV",
        hatchAmps: 0,
        powerEuT: 0,
      }),
    ).toEqual(stats);
    expect(
      getNodePowerReport(helium, { ...n, hatchVoltageTier: "ULV", hatchAmps: 0, powerEuT: 0 })
        .drawEuT,
    ).toBe(draw);
  });

  it("offers only reactor marks that can run the recipe, including voltage gates", () => {
    const recipe = { ...helium, metadata: { fusionEuToStart: 280_000_000 } };
    const handlers = getRecipeMachineHandlers(recipe);
    expect(handlers.map((h) => h.label)).toEqual(
      FUSION_MACHINES.filter((m) => m.mark >= 2).map((m) => m.name),
    );
    expect(applyMachineHandlerToRecipe(recipe, node(0)).machineType).toBe(
      "Fusion Reactor Computer Mark 2",
    );
    expect(getFusionRecipeMark({ ...recipe, eut: 491520 })).toBe(3);
  });

  it("gates startup thresholds at Mark 1/2/3 limits (160M / 320M / 640M EU)", () => {
    for (const [mark, limit] of [
      [1, 160e6],
      [2, 320e6],
      [3, 640e6],
    ]) {
      expect(getFusionRecipeMark({ ...helium, metadata: { fusionEuToStart: limit } })).toBe(mark);
      expect(getFusionRecipeMark({ ...helium, metadata: { fusionEuToStart: limit + 1 } })).toBe(
        mark + 1,
      );
    }
  });

  it("reads both GTCEu fusionEuToStart and legacy fusionStartupEu metadata", () => {
    expect(getFusionStartupEu({ ...helium, metadata: undefined })).toBeUndefined();
    expect(getFusionStartupEu({ ...helium, metadata: { fusionEuToStart: 40_000_000 } })).toBe(
      40_000_000,
    );
    expect(getFusionStartupEu({ ...helium, metadata: { fusionStartupEu: 42 } })).toBe(42);
  });

  it("supports legacy controller aliases while dropping Mark 4/5 and Compact Fusion", () => {
    expect(getFusionMachine("Fusion Control Computer Mark I")?.mark).toBe(1);
    expect(getFusionMachine("Fusion Control Computer Mark II")?.mark).toBe(2);
    expect(getFusionMachine("Fusion Control Computer Mark III")?.mark).toBe(3);
    expect(getFusionMachine("FusionTech MK IV")).toBeUndefined();
    expect(getFusionMachine("Compact Fusion Computer MK-I Prototype")).toBeUndefined();
  });

  it("does not treat power cards as fusion reactors", () => {
    const power = { ...helium, power: { sourceId: "fusion-reactor", euPerTick: -4096, stats: [] } };
    expect(getOverclockedRecipeStats(power, node(2)).eut).toBe(4096);
  });

  it("keeps fusion production and consumption through the real solver and saved-plan load", () => {
    const n = node(2);
    const project: FactoryProject = {
      schemaVersion: 1,
      id: "test",
      name: "Fusion",
      recipes: [helium],
      nodes: [n],
      fuelProfiles: [],
      storages: [...helium.inputs, ...helium.outputs].map((r) => ({
        id: r.id,
        kind: r.kind,
        resourceId: r.id,
        position: { x: 0, y: 0 },
      })),
      edges: [
        ...helium.inputs.map((r) => ({
          id: r.id,
          source: r.id,
          target: n.id,
          resourceKind: r.kind,
          resourceId: r.id,
        })),
        {
          id: "ship",
          source: n.id,
          target: helium.outputs[0].id,
          resourceKind: "fluid",
          resourceId: helium.outputs[0].id,
        },
      ],
    };
    const loaded = normalizeLoadedProject(JSON.parse(JSON.stringify(project)));
    const result = calculateThroughput(loaded);
    expect(result.nodes.fusion.euT).toBe(16384);
    expect(result.nodes.fusion.outputs["fluid:plasma.helium"].amountPerSecond).toBe(625);
    expect(result.nodes.fusion.powerStalled).toBe(false);
    expect(result.edges.ship.transferredPerSecond / 625).toBeCloseTo(1, 6);
    expect(result.nodes.fusion.warnings.join(" ")).not.toContain("runtime calculation");
  });

  it("intersects shared fusion sections by their real controller eligibility", () => {
    const high = { ...helium, id: "high", metadata: { fusionEuToStart: 400_000_000 } };
    const shared = { ...node(2), extraRecipes: [{ recipeId: "high" }] };
    expect(
      getSharedMachineHandlers(
        shared,
        new Map([
          [helium.id, helium],
          [high.id, high],
        ]),
      ).map((h) => h.label),
    ).toEqual(["Fusion Reactor Computer Mark 3"]);
  });
});
