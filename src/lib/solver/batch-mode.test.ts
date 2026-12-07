import { describe, expect, it } from "vitest";
import { calculateThroughput, hasAnySolveNumbers } from "./throughput";
import { buildMachineList } from "@/lib/model/machine-list";
import { deriveNodeVerdict, findUnwiredNodeIds } from "@/components/flow/node-verdict";
import type { FactoryProject, Recipe } from "@/lib/model/types";

function makeRecipe(
  id: string,
  name: string,
  durationTicks: number,
  eut: number,
  inputs: Array<{ id: string; amount: number }>,
  outputs: Array<{ id: string; amount: number }>,
): Recipe {
  return {
    id,
    name,
    machineType: "Assembling Machine",
    minimumTier: "LV",
    durationTicks,
    eut,
    inputs: inputs.map((item) => ({ kind: "item" as const, id: item.id, amount: item.amount })),
    outputs: outputs.map((item) => ({ kind: "item" as const, id: item.id, amount: item.amount })),
    machineHandlers: [
      {
        id: "single:assembler",
        label: "Assembler",
        machineType: "Assembling Machine",
        kind: "single",
        minimumTier: "LV",
      },
    ],
  };
}

function singleStepBatchProject(machineCount: number, targetAmount: number): FactoryProject {
  const recipe = makeRecipe(
    "r:widget",
    "Make Widget",
    40, // 2s per craft
    30, // 600 EU/s -> 1,200 EU per craft
    [],
    [{ id: "item:widget", amount: 1 }],
  );
  return {
    schemaVersion: 1,
    id: "batch-single",
    name: "Single Batch",
    solveMode: true,
    batchMode: true,
    recipes: [recipe],
    nodes: [
      {
        id: "n1",
        recipeId: "r:widget",
        position: { x: 0, y: 0 },
        machineCount,
        parallel: 1,
        overclockTier: "LV",
        enabled: true,
      },
    ],
    storages: [
      {
        id: "s-out",
        kind: "item",
        resourceId: "item:widget",
        position: { x: 300, y: 0 },
        capacity: 10000,
        targetPerSecond: targetAmount,
      },
    ],
    edges: [
      {
        id: "e1",
        source: "n1",
        target: "s-out",
        sourceHandle: "output:item:item%3Awidget",
        targetHandle: "input:item:item%3Awidget",
        resourceKind: "item",
        resourceId: "item:widget",
      },
    ],
    fuelProfiles: [],
  };
}

describe("Planner Batch mode", () => {
  it("computes exact batch crafts, runtime, and total EU for a single recipe", () => {
    const project = singleStepBatchProject(1, 10);
    const result = calculateThroughput(project);

    expect(result.batchMode).toBe(true);
    const node = result.nodes.n1;
    expect(node.batchCrafts).toBeCloseTo(10, 6);
    expect(node.batchDurationSeconds).toBeCloseTo(20, 6);
    expect(node.batchTotalEu).toBeCloseTo(12_000, 3);
    expect(result.batchDurationSeconds).toBeCloseTo(20, 6);
    expect(result.batchTotalEu).toBeCloseTo(12_000, 3);
    expect(node.outputs["item:item:widget"]?.amountPerSecond).toBeCloseTo(10, 6);
  });

  it("divides batch runtime by machineCount while keeping crafts and total EU invariant", () => {
    const project = singleStepBatchProject(4, 10);
    const result = calculateThroughput(project);

    const node = result.nodes.n1;
    expect(node.batchCrafts).toBeCloseTo(10, 6);
    expect(node.batchDurationSeconds).toBeCloseTo(5, 6);
    expect(node.batchTotalEu).toBeCloseTo(12_000, 3);
    expect(result.batchDurationSeconds).toBeCloseTo(5, 6);
    expect(result.batchTotalEu).toBeCloseTo(12_000, 3);

    // Physical machine list keeps user-configured machineCount in Batch mode.
    const machines = buildMachineList(project, result);
    expect(machines).toHaveLength(1);
    expect(machines[0]?.count).toBe(4);
  });

  it("propagates finite quantities through multi-step chains and takes critical-path max duration", () => {
    const plate = makeRecipe(
      "r:plate",
      "Make Plate",
      40, // 2s, 30 EU/t -> 1200 EU/craft, yields 1 plate
      30,
      [],
      [{ id: "item:plate", amount: 1 }],
    );
    const gear = makeRecipe(
      "r:gear",
      "Make Gear",
      20, // 1s, 20 EU/t -> 400 EU/craft, needs 2 plates per gear
      20,
      [{ id: "item:plate", amount: 2 }],
      [{ id: "item:gear", amount: 1 }],
    );
    const project: FactoryProject = {
      schemaVersion: 1,
      id: "batch-chain",
      name: "Chain Batch",
      solveMode: true,
      batchMode: true,
      recipes: [plate, gear],
      nodes: [
        {
          id: "n-plate",
          recipeId: "r:plate",
          position: { x: 0, y: 0 },
          machineCount: 2, // 1 plate/s
          parallel: 1,
          overclockTier: "LV",
          enabled: true,
        },
        {
          id: "n-gear",
          recipeId: "r:gear",
          position: { x: 250, y: 0 },
          machineCount: 1, // 1 gear/s
          parallel: 1,
          overclockTier: "LV",
          enabled: true,
        },
      ],
      storages: [
        {
          id: "s-gear",
          kind: "item",
          resourceId: "item:gear",
          position: { x: 500, y: 0 },
          capacity: 10000,
          targetPerSecond: 5,
        },
      ],
      edges: [
        {
          id: "e-pg",
          source: "n-plate",
          target: "n-gear",
          sourceHandle: "output:item:item%3Aplate",
          targetHandle: "input:item:item%3Aplate",
          resourceKind: "item",
          resourceId: "item:plate",
        },
        {
          id: "e-out",
          source: "n-gear",
          target: "s-gear",
          sourceHandle: "output:item:item%3Agear",
          targetHandle: "input:item:item%3Agear",
          resourceKind: "item",
          resourceId: "item:gear",
        },
      ],
      fuelProfiles: [],
    };

    const result = calculateThroughput(project);
    // 5 gears require 10 plates.
    expect(result.nodes["n-gear"].batchCrafts).toBeCloseTo(5, 6);
    expect(result.nodes["n-plate"].batchCrafts).toBeCloseTo(10, 6);
    // 10 plates on 2 machines @ 2s/craft = 10s; 5 gears on 1 machine @ 1s/craft = 5s.
    expect(result.nodes["n-plate"].batchDurationSeconds).toBeCloseTo(10, 6);
    expect(result.nodes["n-gear"].batchDurationSeconds).toBeCloseTo(5, 6);
    // Critical path max = 10s.
    expect(result.batchDurationSeconds).toBeCloseTo(10, 6);
    // Total EU = 10 * 1200 + 5 * 400 = 14,000 EU.
    expect(result.batchTotalEu).toBeCloseTo(14_000, 3);
  });

  it("calculates raw materials for multi-step chains with unwired raw inputs without leaking boundary ids", () => {
    const smelt = makeRecipe(
      "r:ingot",
      "Smelt Ingot",
      20,
      10,
      [{ id: "item:ore", amount: 1 }],
      [{ id: "item:ingot", amount: 1 }],
    );
    const press = makeRecipe(
      "r:plate",
      "Roll Plate",
      40,
      30,
      [{ id: "item:ingot", amount: 1 }],
      [{ id: "item:plate", amount: 1 }],
    );
    const gear = makeRecipe(
      "r:gear",
      "Make Gear",
      20,
      20,
      [{ id: "item:plate", amount: 2 }],
      [{ id: "item:gear", amount: 1 }],
    );
    const project: FactoryProject = {
      schemaVersion: 1,
      id: "batch-raw-chain",
      name: "Raw Chain Batch",
      solveMode: true,
      batchMode: true,
      recipes: [smelt, press, gear],
      nodes: [
        {
          id: "n-ingot",
          recipeId: "r:ingot",
          position: { x: 0, y: 0 },
          machineCount: 1,
          parallel: 1,
          overclockTier: "LV",
          enabled: true,
        },
        {
          id: "n-plate",
          recipeId: "r:plate",
          position: { x: 250, y: 0 },
          machineCount: 2,
          parallel: 1,
          overclockTier: "LV",
          enabled: true,
        },
        {
          id: "n-gear",
          recipeId: "r:gear",
          position: { x: 500, y: 0 },
          machineCount: 1,
          parallel: 1,
          overclockTier: "LV",
          enabled: true,
        },
      ],
      storages: [
        {
          id: "s-gear",
          kind: "item",
          resourceId: "item:gear",
          position: { x: 750, y: 0 },
          targetPerSecond: 5,
        },
      ],
      edges: [
        {
          id: "e-ip",
          source: "n-ingot",
          target: "n-plate",
          resourceKind: "item",
          resourceId: "item:ingot",
        },
        {
          id: "e-pg",
          source: "n-plate",
          target: "n-gear",
          resourceKind: "item",
          resourceId: "item:plate",
        },
        {
          id: "e-out",
          source: "n-gear",
          target: "s-gear",
          resourceKind: "item",
          resourceId: "item:gear",
        },
      ],
      fuelProfiles: [],
    };

    const result = calculateThroughput(project);
    expect(result.nodes["n-gear"].batchCrafts).toBeCloseTo(5, 6);
    expect(result.nodes["n-plate"].batchCrafts).toBeCloseTo(10, 6);
    expect(result.nodes["n-ingot"].batchCrafts).toBeCloseTo(10, 6);
    expect(result.batchDurationSeconds).toBeCloseTo(10, 6);
    expect(result.batchTotalEu).toBeCloseTo(10 * 200 + 10 * 1200 + 5 * 400, 3);

    expect(result.externalInputs).toHaveLength(1);
    expect(result.externalInputs[0]?.resourceId).toBe("item:ore");
    expect(result.externalInputs[0]?.deficitPerSecond).toBeCloseTo(10, 6);

    expect(result.unconsumedOutputs).toHaveLength(1);
    expect(result.unconsumedOutputs[0]?.resourceId).toBe("item:gear");
    expect(result.unconsumedOutputs[0]?.surplusPerSecond).toBeCloseTo(5, 6);

    expect(Object.keys(result.storages).some((id) => id.startsWith("boundary-"))).toBe(false);
    expect(Object.keys(result.edges).some((id) => id.startsWith("boundary-edge-"))).toBe(false);
  });

  it("handles unwired fluid inputs and unwired byproducts when solving a target", () => {
    const electrolyzer: Recipe = {
      id: "r:water-electrolysis",
      name: "Water Electrolysis",
      machineType: "Electrolyzer",
      minimumTier: "LV",
      durationTicks: 100,
      eut: 30,
      inputs: [{ kind: "fluid", id: "water", displayName: "Water", amount: 1000 }],
      outputs: [
        { kind: "fluid", id: "hydrogen", displayName: "Hydrogen", amount: 2000 },
        { kind: "fluid", id: "oxygen", displayName: "Oxygen", amount: 1000 },
      ],
    };
    const project: FactoryProject = {
      schemaVersion: 1,
      id: "batch-multi-output",
      name: "Multi Output Batch",
      solveMode: true,
      batchMode: true,
      recipes: [electrolyzer],
      nodes: [
        {
          id: "n-elec",
          recipeId: "r:water-electrolysis",
          position: { x: 0, y: 0 },
          machineCount: 1,
          parallel: 1,
          overclockTier: "LV",
          enabled: true,
        },
      ],
      storages: [
        {
          id: "s-h2",
          kind: "fluid",
          resourceId: "hydrogen",
          displayName: "Hydrogen",
          position: { x: 300, y: 0 },
          targetPerSecond: 4000,
        },
      ],
      edges: [
        {
          id: "e-h2",
          source: "n-elec",
          target: "s-h2",
          resourceKind: "fluid",
          resourceId: "hydrogen",
        },
      ],
      fuelProfiles: [],
    };

    const result = calculateThroughput(project);
    expect(result.nodes["n-elec"].batchCrafts).toBeCloseTo(2, 6);
    expect(result.externalInputs).toHaveLength(1);
    expect(result.externalInputs[0]?.resourceId).toBe("water");
    expect(result.externalInputs[0]?.deficitPerSecond).toBeCloseTo(2000, 6);

    const byOutputId = new Map(result.unconsumedOutputs.map((entry) => [entry.resourceId, entry.surplusPerSecond]));
    expect(byOutputId.get("hydrogen")).toBeCloseTo(4000, 6);
    expect(byOutputId.get("oxygen")).toBeCloseTo(2000, 6);
  });

  it("respects an explicit source drawer ceiling alongside unwired inputs", () => {
    const alloy = makeRecipe(
      "r:alloy",
      "Make Alloy",
      20,
      16,
      [
        { id: "item:copper", amount: 3 },
        { id: "item:tin", amount: 1 },
      ],
      [{ id: "item:bronze", amount: 4 }],
    );
    const makeProject = (maxCopper: number): FactoryProject => ({
      schemaVersion: 1,
      id: "batch-source-cap",
      name: "Source Cap Batch",
      solveMode: true,
      batchMode: true,
      recipes: [alloy],
      nodes: [
        {
          id: "n-alloy",
          recipeId: "r:alloy",
          position: { x: 200, y: 0 },
          machineCount: 1,
          parallel: 1,
          overclockTier: "LV",
          enabled: true,
        },
      ],
      storages: [
        {
          id: "s-copper",
          kind: "item",
          resourceId: "item:copper",
          position: { x: 0, y: 0 },
          targetPerSecond: -maxCopper,
          targetMode: "at-most",
        },
        {
          id: "s-bronze",
          kind: "item",
          resourceId: "item:bronze",
          position: { x: 400, y: 0 },
          targetPerSecond: 8,
        },
      ],
      edges: [
        {
          id: "e-in",
          source: "s-copper",
          target: "n-alloy",
          resourceKind: "item",
          resourceId: "item:copper",
        },
        {
          id: "e-out",
          source: "n-alloy",
          target: "s-bronze",
          resourceKind: "item",
          resourceId: "item:bronze",
        },
      ],
      fuelProfiles: [],
    });

    const enough = calculateThroughput(makeProject(10));
    expect(enough.storages["s-bronze"]?.targetUnreachable).toBeFalsy();
    const byInput = new Map(enough.externalInputs.map((entry) => [entry.resourceId, entry.deficitPerSecond]));
    expect(byInput.get("item:copper")).toBeCloseTo(6, 6);
    expect(byInput.get("item:tin")).toBeCloseTo(2, 6);

    const capped = calculateThroughput(makeProject(4));
    expect(capped.storages["s-bronze"]?.targetUnreachable).toBe(true);
  });

  it("ignores solvePin in Batch mode and suppresses false unwired verdicts only in Batch mode", () => {
    const recipe = makeRecipe(
      "r:wire",
      "Make Wire",
      20,
      8,
      [{ id: "item:ingot", amount: 1 }],
      [{ id: "item:wire", amount: 2 }],
    );
    const batchProject: FactoryProject = {
      schemaVersion: 1,
      id: "batch-pin-verdict",
      name: "Pin & Verdict",
      solveMode: true,
      batchMode: true,
      recipes: [recipe],
      nodes: [
        {
          id: "n-wire",
          recipeId: "r:wire",
          position: { x: 0, y: 0 },
          machineCount: 1,
          parallel: 1,
          overclockTier: "LV",
          solvePin: 2,
          enabled: true,
        },
      ],
      storages: [],
      edges: [],
      fuelProfiles: [],
    };

    expect(hasAnySolveNumbers(batchProject)).toBe(false);
    const batchResult = calculateThroughput(batchProject);
    expect(batchResult.batchDurationSeconds).toBe(0);
    expect(findUnwiredNodeIds(batchProject, batchResult)).toEqual([]);
    expect(deriveNodeVerdict(batchProject, batchResult, "n-wire").kind).toBe("demand-set");

    const solveProject: FactoryProject = { ...batchProject, batchMode: undefined };
    expect(hasAnySolveNumbers(solveProject)).toBe(true);
    expect(deriveNodeVerdict(solveProject, calculateThroughput(solveProject), "n-wire").kind).toBe("unwired");

    const buildProject: FactoryProject = { ...batchProject, solveMode: undefined, batchMode: undefined };
    expect(deriveNodeVerdict(buildProject, calculateThroughput(buildProject), "n-wire").kind).toBe("unwired");
  });
});
