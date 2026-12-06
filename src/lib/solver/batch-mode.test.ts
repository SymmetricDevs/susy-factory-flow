import { describe, expect, it } from "vitest";
import { calculateThroughput } from "./throughput";
import { buildMachineList } from "@/lib/model/machine-list";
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
});
