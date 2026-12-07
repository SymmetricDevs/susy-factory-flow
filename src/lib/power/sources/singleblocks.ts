import { susyFuelProfiles } from "@/lib/model/fuels";
import { findFuel, powerPlannerData } from "../planner-data";
import type { PowerModel, PowerSelectOption, PowerSourceDefinition } from "../types";
import { formatAmount, liters, percent, stat, tierOptions, tierPower } from "./helpers";

const BASIC_GENERATOR_TIERS = ["LV", "MV", "HV"] as const;
const ADVANCED_GENERATOR_TIERS = ["LV", "MV", "HV", "EV", "IV"] as const;

const LIQUID_COMBUSTION_FUEL_IDS = [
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
  "ethanol",
  "methanol",
] as const;

const FUEL_CELL_FUEL_IDS = [
  "hydrogen_rich_syngas",
  "monoxide_rich_syngas",
  "methane",
  "methanol",
  "ethanol",
  "bio_diesel",
] as const;

const COMBUSTION_FUELS = LIQUID_COMBUSTION_FUEL_IDS.map((id) => {
  const profile = susyFuelProfiles.find((entry) => entry.id === id);
  return {
    key: id,
    name: profile?.name ?? id,
    euPerLiter: profile?.euPerLiter ?? 100,
  };
});

const GAS_FUELS = powerPlannerData.gasTurbineFuels;

const FUEL_CELL_FUELS = FUEL_CELL_FUEL_IDS.map((id) => {
  const gt = findFuel(GAS_FUELS, id);
  const profile = susyFuelProfiles.find((entry) => entry.id === id);
  return {
    key: id,
    name: gt?.name ?? profile?.name ?? id,
    euPerLiter: (profile?.euPerLiter ?? gt.euPerLiter / 1.5) * 2,
  };
});

function fuelSelectOptions<T extends { key?: string; id?: string; name: string }>(
  table: T[],
): PowerSelectOption[] {
  return table.map((entry) => ({
    key: entry.key ?? entry.id ?? entry.name,
    label: entry.name,
  }));
}

const steamTurbine: PowerSourceDefinition = {
  id: "steam-turbine",
  name: "Steam Turbine",
  group: "turbines",
  unlock: "LV",
  blurb: "Consumes Steam to generate EU and outputs Exhaust Steam.",
  settings: [
    {
      type: "select",
      id: "tier",
      label: "Machine tier",
      options: tierOptions(BASIC_GENERATOR_TIERS),
      defaultKey: "LV",
    },
  ],
  compute(read): PowerModel {
    const tier = read.select("tier");
    const euPerTick = tierPower(tier);
    // 960 L Steam / 10 ticks at 32 EU/t -> 3 L Steam per EU (exhaust returned 1:1).
    const steamPerTick = euPerTick * 3;
    return {
      euPerTick,
      inputs: [liters("Steam", steamPerTick)],
      outputs: [liters("Exhaust Steam", steamPerTick)],
      stats: [
        stat("Yield", "0.33 EU/L"),
        stat("Exhaust recovery", "100%"),
      ],
    };
  },
};

const gasTurbine: PowerSourceDefinition = {
  id: "gas-turbine",
  name: "Gas Turbine",
  group: "turbines",
  unlock: "LV",
  blurb: "Burns SuSy turbine fuels to produce EU and Flue Gas.",
  settings: [
    {
      type: "select",
      id: "tier",
      label: "Machine tier",
      options: tierOptions(BASIC_GENERATOR_TIERS),
      defaultKey: "LV",
    },
    {
      type: "select",
      id: "fuel",
      label: "Fuel",
      options: fuelSelectOptions(GAS_FUELS),
      defaultKey: "methane",
    },
  ],
  compute(read): PowerModel {
    const tier = read.select("tier");
    const fuel = findFuel(GAS_FUELS, read.select("fuel"));
    const euPerTick = tierPower(tier);
    const scale = euPerTick / fuel.eut;
    const fuelPerTick = (fuel.amount / fuel.durationTicks) * scale;
    const fluePerTick = (fuel.flueGasAmount / fuel.durationTicks) * scale;
    return {
      euPerTick,
      inputs: [liters(fuel.name, fuelPerTick)],
      outputs: fluePerTick > 0 ? [liters("Flue Gas", fluePerTick)] : [],
      stats: [
        stat("Fuel value", `${formatAmount(fuel.euPerLiter)} EU/L`),
        stat("Cycle", `${fuel.durationTicks} ticks @ ${fuel.eut} EU/t`),
      ],
    };
  },
};

const combustionGenerator: PowerSourceDefinition = {
  id: "combustion-generator",
  name: "Combustion Generator",
  group: "burners",
  unlock: "LV",
  blurb: "Burns liquid combustion fuels at 1x Thermodynamics energy density.",
  settings: [
    {
      type: "select",
      id: "tier",
      label: "Machine tier",
      options: tierOptions(BASIC_GENERATOR_TIERS),
      defaultKey: "LV",
    },
    {
      type: "select",
      id: "fuel",
      label: "Fuel",
      options: fuelSelectOptions(COMBUSTION_FUELS),
      defaultKey: "bio_diesel",
    },
  ],
  compute(read): PowerModel {
    const tier = read.select("tier");
    const fuel = findFuel(COMBUSTION_FUELS, read.select("fuel"));
    const euPerTick = tierPower(tier);
    const fuelPerTick = euPerTick / fuel.euPerLiter;
    return {
      euPerTick,
      inputs: [liters(fuel.name, fuelPerTick)],
      outputs: [],
      stats: [
        stat("Fuel value", `${formatAmount(fuel.euPerLiter)} EU/L`),
        stat("Efficiency", percent(1)),
      ],
    };
  },
};

const lowTempFuelCell: PowerSourceDefinition = {
  id: "low-temperature-fuel-cell",
  name: "Low Temperature Fuel Cell",
  group: "burners",
  unlock: "HV",
  blurb: "Electrochemical fuel cell running fuels at 2x combustion efficiency with Oxygen.",
  settings: [
    {
      type: "select",
      id: "tier",
      label: "Output tier",
      options: tierOptions(ADVANCED_GENERATOR_TIERS),
      defaultKey: "HV",
    },
    {
      type: "select",
      id: "fuel",
      label: "Fuel",
      options: fuelSelectOptions(FUEL_CELL_FUELS),
      defaultKey: "hydrogen_rich_syngas",
    },
  ],
  compute(read): PowerModel {
    const tier = read.select("tier");
    const fuel = findFuel(FUEL_CELL_FUELS, read.select("fuel"));
    const euPerTick = tierPower(tier);
    const fuelPerTick = euPerTick / fuel.euPerLiter;
    const oxygenPerTick = fuelPerTick * 0.5;
    return {
      euPerTick,
      inputs: [liters(fuel.name, fuelPerTick), liters("Oxygen Gas", oxygenPerTick)],
      outputs: [],
      stats: [
        stat("Effective yield", `${formatAmount(fuel.euPerLiter)} EU/L`),
        stat("Efficiency boost", "2x base fuel"),
      ],
    };
  },
};

const highTempFuelCell: PowerSourceDefinition = {
  id: "high-temperature-fuel-cell",
  name: "High Temperature Fuel Cell",
  group: "burners",
  unlock: "EV",
  blurb: "Solid-oxide fuel cell converting syngas and hydrocarbon fuels at 2x efficiency.",
  settings: [
    {
      type: "select",
      id: "tier",
      label: "Output tier",
      options: tierOptions(["HV", "EV", "IV", "LuV"]),
      defaultKey: "EV",
    },
    {
      type: "select",
      id: "fuel",
      label: "Fuel",
      options: fuelSelectOptions(FUEL_CELL_FUELS),
      defaultKey: "methane",
    },
  ],
  compute(read): PowerModel {
    const tier = read.select("tier");
    const fuel = findFuel(FUEL_CELL_FUELS, read.select("fuel"));
    const euPerTick = tierPower(tier);
    const fuelPerTick = euPerTick / fuel.euPerLiter;
    const oxygenPerTick = fuelPerTick * 0.5;
    return {
      euPerTick,
      inputs: [liters(fuel.name, fuelPerTick), liters("Oxygen Gas", oxygenPerTick)],
      outputs: [],
      stats: [
        stat("Effective yield", `${formatAmount(fuel.euPerLiter)} EU/L`),
        stat("Efficiency boost", "2x base fuel"),
      ],
    };
  },
};

export const singleblockSources: PowerSourceDefinition[] = [
  steamTurbine,
  gasTurbine,
  combustionGenerator,
  lowTempFuelCell,
  highTempFuelCell,
];
