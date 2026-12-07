import type { PowerModel, PowerSourceDefinition } from "../types";
import { formatAmount, stat, tierOptions, tierPower } from "./helpers";

const MONO_SOLAR_TIERS = ["ULV", "LV", "MV", "HV"] as const;
const MULTI_JUNCTION_SOLAR_TIERS = ["HV", "EV", "IV", "LuV"] as const;

const monoSiliconSolarPanel: PowerSourceDefinition = {
  id: "mono-silicon-solar-panel",
  name: "Monocrystalline Silicon Solar Panel",
  group: "passive",
  unlock: "LV",
  blurb: "Fuel-free daytime solar generator.",
  settings: [
    {
      type: "select",
      id: "tier",
      label: "Panel tier",
      options: tierOptions(MONO_SOLAR_TIERS),
      defaultKey: "LV",
    },
  ],
  compute(read): PowerModel {
    const tier = read.select("tier");
    const euPerTick = tierPower(tier);
    return {
      euPerTick,
      inputs: [],
      outputs: [],
      stats: [
        stat("Daytime output", `${formatAmount(euPerTick)} EU/t`),
        stat("Fuel upkeep", "None"),
      ],
      warnings: ["Generates full power only during daytime under clear sky."],
    };
  },
};

const multiJunctionSolarPanel: PowerSourceDefinition = {
  id: "multi-junction-solar-panel",
  name: "Multi-Junction Solar Panel",
  group: "passive",
  unlock: "EV",
  blurb: "High-voltage solar array with zero fuel consumption.",
  settings: [
    {
      type: "select",
      id: "tier",
      label: "Panel tier",
      options: tierOptions(MULTI_JUNCTION_SOLAR_TIERS),
      defaultKey: "EV",
    },
  ],
  compute(read): PowerModel {
    const tier = read.select("tier");
    const euPerTick = tierPower(tier);
    return {
      euPerTick,
      inputs: [],
      outputs: [],
      stats: [
        stat("Daytime output", `${formatAmount(euPerTick)} EU/t`),
        stat("Fuel upkeep", "None"),
      ],
      warnings: ["Generates full power only during daytime under clear sky."],
    };
  },
};

export const passiveSources: PowerSourceDefinition[] = [
  monoSiliconSolarPanel,
  multiJunctionSolarPanel,
];
