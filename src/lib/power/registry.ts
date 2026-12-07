import { endgameSources } from "./sources/endgame";
import { engineSources } from "./sources/engines";
import { passiveSources } from "./sources/passive";
import { singleblockSources } from "./sources/singleblocks";
import { steamMakerSources } from "./sources/steam-makers";
import { turbineSources } from "./sources/turbines";
import type { PowerGroupId, PowerSourceDefinition } from "./types";

/**
 * The order groups appear in the Power picker and Recipe Search filters.
 * Keeping every group a clean SuSy/GTCEu category.
 */
export const POWER_GROUPS: Array<{ id: PowerGroupId; name: string }> = [
  { id: "burners", name: "Singleblock Generators & Fuel Cells" },
  { id: "turbines", name: "Steam, Gas & Plasma Turbines" },
  { id: "steam", name: "Boilers (make Steam)" },
  { id: "engines", name: "Combustion Engines" },
  { id: "passive", name: "Solar Panels" },
  { id: "endgame", name: "Fusion Reactors" },
];

export const POWER_SOURCES: PowerSourceDefinition[] = [
  ...singleblockSources,
  ...steamMakerSources,
  ...engineSources,
  ...turbineSources,
  ...passiveSources,
  ...endgameSources,
];

const BY_ID = new Map<string, PowerSourceDefinition>(
  POWER_SOURCES.map((source) => [source.id, source]),
);

export function getPowerSource(sourceId: string | undefined): PowerSourceDefinition | undefined {
  return sourceId ? BY_ID.get(sourceId) : undefined;
}
