import { DEFAULT_FUEL_PROFILE_ID, susyFuelProfiles } from "@/lib/model/fuels";
import { PROJECT_SCHEMA_VERSION, type FactoryProject } from "@/lib/model/types";

export function createEmptyProject(): FactoryProject {
  const now = new Date().toISOString();

  return {
    schemaVersion: PROJECT_SCHEMA_VERSION,
    id: "manual-project",
    name: "SUSY Planner",
    recipes: [],
    nodes: [],
    storages: [],
    edges: [],
    fuelProfiles: susyFuelProfiles,
    selectedFuelProfileId: DEFAULT_FUEL_PROFILE_ID,
    notes: "Dataset-backed plan. Recipes must come from a normalized SuSy dataset.",
    metadata: {
      createdAt: now,
      updatedAt: now,
    },
  };
}
