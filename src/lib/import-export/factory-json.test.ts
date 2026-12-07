import { describe, expect, it } from "vitest";
import { loadBiodieselDemoProject } from "@/examples";
import { parseDatasetManifestJson, parseRecipeDatasetJson } from "./dataset-json";
import { parseFactoryProjectJson, serializeFactoryProject } from "./factory-json";

describe("factory JSON import/export", () => {
  it("round-trips the biodiesel demo through the public schema", () => {
    const project = loadBiodieselDemoProject();
    const json = serializeFactoryProject(project);
    const parsed = parseFactoryProjectJson(json);

    expect(parsed.name).toBe(project.name);
    expect(parsed.recipes).toHaveLength(7);
    expect(parsed.nodes).toHaveLength(7);
    expect(parsed.metadata?.isDemo).toBe(true);
  });

  it("fills missing handler machine types before export validation", () => {
    const project = loadBiodieselDemoProject();
    const recipe = project.recipes[0]!;
    project.recipes[0] = {
      ...recipe,
      machineHandlers: [
        {
          id: "legacy-handler",
          label: "Apiary",
          machineType: undefined,
          minimumTier: "NONE",
          kind: "multiblock",
        } as unknown as NonNullable<typeof recipe.machineHandlers>[number],
      ],
    };

    const exported = JSON.parse(serializeFactoryProject(project));
    expect(exported.recipes[0].machineHandlers[0]).toMatchObject({
      label: "Apiary",
      machineType: "Apiary",
    });
  });

  it("reports invalid JSON and invalid factory data", () => {
    expect(() => parseFactoryProjectJson("{")).toThrow(/Invalid JSON/);
    expect(() =>
      parseFactoryProjectJson(
        JSON.stringify({
          schemaVersion: 1,
          id: "bad",
          name: "",
          recipes: [],
          nodes: [],
          edges: [],
          fuelProfiles: [],
        }),
      ),
    ).toThrow(/Invalid factory project/);
  });

  it("accepts recipes with zero outputs (unpicked crop-farm placeholder)", () => {
    const project = parseFactoryProjectJson(
      JSON.stringify({
        schemaVersion: 1,
        id: "crop-placeholder",
        name: "Crop placeholder plan",
        recipes: [
          {
            id: "factoryflow:crop-farm:empty",
            name: "Crop Farm",
            machineType: "Crop Farm",
            minimumTier: "ULV",
            durationTicks: 256,
            eut: 0,
            inputs: [],
            outputs: [],
          },
        ],
        nodes: [
          {
            id: "node-crop",
            recipeId: "factoryflow:crop-farm:empty",
            machineCount: 1,
            parallel: 1,
            overclockTier: "ULV",
            enabled: true,
            position: { x: 0, y: 0 },
          },
        ],
        edges: [],
        fuelProfiles: [],
      }),
    );

    expect(project.recipes[0]?.outputs).toEqual([]);
  });

  it("normalizes hidden fractional recipe parallelism to one operation", () => {
    const project = parseFactoryProjectJson(
      JSON.stringify({
        schemaVersion: 1,
        id: "fractional-parallel",
        name: "Fractional parallel",
        recipes: [],
        nodes: [
          {
            id: "node-1",
            recipeId: "recipe-1",
            machineCount: 1,
            parallel: 0.01,
            overclockTier: "HV",
            enabled: true,
            position: { x: 0, y: 0 },
          },
        ],
        edges: [],
        fuelProfiles: [],
      }),
    );

    expect(project.nodes[0]?.parallel).toBe(1);
  });

  it("accepts zero output machine config tiers for disabled production states", () => {
    const project = parseFactoryProjectJson(
      JSON.stringify({
        schemaVersion: 1,
        id: "zero-output-control",
        name: "Zero output control",
        recipes: [
          {
            id: "bee-recipe",
            name: "Bee Produce: Test Bee",
            machineType: "Apiary",
            minimumTier: "NONE",
            durationTicks: 550,
            eut: 0,
            inputs: [{ kind: "item", id: "factoryflow:bee_species:test", amount: 1 }],
            outputs: [{ kind: "item", id: "test:comb", amount: 1 }],
            machineConfigControls: [
              {
                id: "beeEnvironment",
                label: "Climate",
                minimumKey: "wrong",
                defaultKey: "preferred",
                tiers: [
                  {
                    key: "wrong",
                    label: "Wrong",
                    outputMultiplier: 0,
                    resource: {
                      kind: "item",
                      id: "factoryflow:bee_environment_wrong",
                      amount: 1,
                    },
                  },
                ],
              },
            ],
          },
        ],
        nodes: [],
        edges: [],
        fuelProfiles: [],
      }),
    );

    expect(project.recipes[0]?.machineConfigControls?.[0]?.tiers[0]?.outputMultiplier).toBe(0);
  });

  it("validates normalized recipe datasets", () => {
    const dataset = parseRecipeDatasetJson(
      JSON.stringify({
        schemaVersion: 1,
        datasetVersionId: "susy-test",
        packVersion: "test",
        sourceInfo: {
          sourceId: "nesql",
          generatedAt: "2026-05-19T00:00:00.000Z",
        },
        resources: [
          {
            id: "item:gregtech:test",
            kind: "item",
            displayName: "Test Dust",
          },
        ],
        recipes: [
          {
            id: "recipe-test",
            name: "Test Dust",
            machineType: "Macerator",
            minimumTier: "LV",
            durationTicks: 200,
            eut: 30,
            inputs: [{ kind: "item", id: "ore:test", amount: 1 }],
            outputs: [{ kind: "item", id: "item:gregtech:test", amount: 2 }],
            source: {
              datasetVersionId: "susy-test",
              recipeMap: "macerator",
              exporter: "nesql",
            },
          },
        ],
        oreDictionary: {},
        recipeMaps: ["macerator"],
        generatedAt: "2026-05-19T00:00:00.000Z",
      }),
    );

    expect(dataset.sourceInfo.sourceId).toBe("nesql");
    expect(dataset.recipes[0]?.source?.recipeMap).toBe("macerator");
  });

  it("validates dataset manifests with version metadata", () => {
    const manifest = parseDatasetManifestJson(
      JSON.stringify({
        schemaVersion: 1,
        latestStableVersion: "susy-0.2.0.5",
        versions: [
          {
            id: "susy-0.2.0.5",
            packVersion: "0.2.0.5",
            channel: "stable",
            publishedAt: "2026-05-19T00:00:00.000Z",
            manifestPath: "/datasets/susy/datasets.manifest.json",
            recipeDatasetPath: "/datasets/susy/0.2.0.5/recipes.json",
            sourceInfo: {
              sourceId: "susy-oracle",
              generatedAt: "2026-05-19T00:00:00.000Z",
            },
          },
        ],
      }),
    );

    expect(manifest.latestStableVersion).toBe("susy-0.2.0.5");
    expect(manifest.versions[0]?.recipeDatasetPath).toBe("/datasets/susy/0.2.0.5/recipes.json");

    // Legacy manifests using gtnhVersion and gtnh-oracle still parse cleanly.
    const legacyManifest = parseDatasetManifestJson(
      JSON.stringify({
        schemaVersion: 1,
        versions: [
          {
            id: "legacy-1",
            gtnhVersion: "0.1.0",
            channel: "stable",
            publishedAt: "2026-05-19T00:00:00.000Z",
            manifestPath: "/datasets/susy/datasets.manifest.json",
            recipeDatasetPath: "/datasets/susy/0.1.0/recipes.json.gz",
            sourceInfo: {
              sourceId: "gtnh-oracle",
              generatedAt: "2026-05-19T00:00:00.000Z",
            },
          },
        ],
      }),
    );
    expect(legacyManifest.versions[0]?.packVersion).toBe("0.1.0");
  });
});
