import { susyFuelProfiles } from "@/lib/model/fuels";
import { findFuel } from "../planner-data";
import type { PowerModel, PowerSelectOption, PowerSourceDefinition } from "../types";
import { formatAmount, liters, percent, stat } from "./helpers";

const ENGINE_FUEL_IDS = [
  "bio_diesel",
  "diesel",
  "midgrade_diesel",
  "premium_diesel",
  "supreme_diesel",
  "gasoline",
  "midgrade_gasoline",
  "premium_gasoline",
  "supreme_gasoline",
  "kerosene",
  "midgrade_kerosene",
  "premium_kerosene",
  "supreme_kerosene",
  "fuel_oil",
] as const;

const ENGINE_FUELS = ENGINE_FUEL_IDS.map((id) => {
  const profile = susyFuelProfiles.find((entry) => entry.id === id);
  return {
    key: id,
    name: profile?.name ?? id,
    euPerLiter: profile?.euPerLiter ?? 500,
  };
});

const FUEL_OPTIONS: PowerSelectOption[] = ENGINE_FUELS.map((fuel) => ({
  key: fuel.key,
  label: fuel.name,
}));

const internalCombustionGenerator: PowerSourceDefinition = {
  id: "internal-combustion-generator",
  name: "Internal Combustion Generator",
  group: "engines",
  unlock: "EV",
  blurb: "SuSy multiblock engine burning refined fuels with Air or Oxygen boost.",
  settings: [
    { type: "select", id: "fuel", label: "Fuel", options: FUEL_OPTIONS, defaultKey: "diesel" },
    {
      type: "select",
      id: "boost",
      label: "Oxidizer",
      options: [
        { key: "none", label: "Unboosted (1x)" },
        { key: "air", label: "Air boost (1.5x)" },
        { key: "oxygen", label: "Oxygen boost (2x)" },
      ],
      defaultKey: "oxygen",
    },
  ],
  compute(read): PowerModel {
    const fuel = findFuel(ENGINE_FUELS, read.select("fuel"));
    const boost = read.select("boost");
    const multiplier = boost === "oxygen" ? 2 : boost === "air" ? 1.5 : 1;
    const euPerTick = 2048 * multiplier;
    const fuelPerTick = euPerTick / fuel.euPerLiter;
    const inputs = [liters(fuel.name, fuelPerTick), liters("Lubricant", 0.05)];
    if (boost === "oxygen") {
      inputs.push(liters("Oxygen Gas", 2));
    } else if (boost === "air") {
      inputs.push(liters("Air", 10));
    }
    return {
      euPerTick,
      inputs,
      outputs: [liters("Flue Gas", fuelPerTick * 0.8)],
      stats: [
        stat("Output", `${formatAmount(euPerTick)} EU/t`),
        stat("Fuel value", `${formatAmount(fuel.euPerLiter)} EU/L`),
        stat("Boost", percent(multiplier)),
      ],
    };
  },
};

const largeCombustionEngine: PowerSourceDefinition = {
  id: "large-combustion-engine",
  name: "Large Combustion Engine",
  group: "engines",
  unlock: "EV",
  blurb: "GTCEu 2,048 EU/t engine; triples output to 6,144 EU/t with Oxygen boost.",
  settings: [
    { type: "select", id: "fuel", label: "Fuel", options: FUEL_OPTIONS, defaultKey: "diesel" },
    { type: "toggle", id: "oxygen", label: "Oxygen boosted", defaultOn: true },
  ],
  compute(read): PowerModel {
    const fuel = findFuel(ENGINE_FUELS, read.select("fuel"));
    const oxygen = read.on("oxygen");
    const euPerTick = oxygen ? 6144 : 2048;
    // GTCEu LCE boosts output 3x while burning fuel at 2x efficiency.
    const fuelPerTick = oxygen ? (2048 * 2) / fuel.euPerLiter : 2048 / fuel.euPerLiter;
    return {
      euPerTick,
      inputs: [
        liters(fuel.name, fuelPerTick),
        liters("Lubricant", 0.05),
        ...(oxygen ? [liters("Oxygen Gas", 2)] : [liters("Air", 10)]),
      ],
      outputs: [],
      stats: [
        stat("Effective efficiency", oxygen ? "150%" : "100%"),
        stat("Fuel value", `${formatAmount(fuel.euPerLiter)} EU/L`),
      ],
    };
  },
};

const extremeCombustionEngine: PowerSourceDefinition = {
  id: "extreme-combustion-engine",
  name: "Extreme Combustion Engine",
  group: "engines",
  unlock: "IV",
  blurb: "GTCEu 8,192 EU/t engine; triples output to 24,576 EU/t with Liquid Oxygen.",
  settings: [
    {
      type: "select",
      id: "fuel",
      label: "Fuel",
      options: FUEL_OPTIONS,
      defaultKey: "supreme_gasoline",
    },
    { type: "toggle", id: "oxygen", label: "Liquid Oxygen boosted", defaultOn: true },
  ],
  compute(read): PowerModel {
    const fuel = findFuel(ENGINE_FUELS, read.select("fuel"));
    const oxygen = read.on("oxygen");
    const euPerTick = oxygen ? 24576 : 8192;
    const fuelPerTick = oxygen ? (8192 * 2) / fuel.euPerLiter : 8192 / fuel.euPerLiter;
    return {
      euPerTick,
      inputs: [
        liters(fuel.name, fuelPerTick),
        liters("Lubricant", 0.1),
        ...(oxygen ? [liters("Liquid Oxygen", 1)] : [liters("Air", 20)]),
      ],
      outputs: [],
      stats: [
        stat("Effective efficiency", oxygen ? "150%" : "100%"),
        stat("Fuel value", `${formatAmount(fuel.euPerLiter)} EU/L`),
      ],
    };
  },
};

export const engineSources: PowerSourceDefinition[] = [
  internalCombustionGenerator,
  largeCombustionEngine,
  extremeCombustionEngine,
];
