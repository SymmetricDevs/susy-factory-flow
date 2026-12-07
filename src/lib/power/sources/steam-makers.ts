import { findFuel, powerPlannerData } from "../planner-data";
import type { PowerModel, PowerSelectOption, PowerSourceDefinition } from "../types";
import { formatAmount, items, liters, stat } from "./helpers";

const SOLID_BOILER_FUELS = powerPlannerData.boilerFuels.filter((f) => f.kind === "item");
const LIQUID_BOILER_FUELS = powerPlannerData.boilerFuels.filter((f) => f.kind === "fluid");
const LARGE_BOILER_FUELS = powerPlannerData.boilerFuels;

function fuelOptions(fuels: typeof powerPlannerData.boilerFuels): PowerSelectOption[] {
  return fuels.map((entry) => ({ key: entry.key, label: entry.name }));
}

const smallSolidBoiler: PowerSourceDefinition = {
  id: "small-solid-boiler",
  name: "Small Steam Solid Fuel Boiler",
  group: "steam",
  unlock: "ULV",
  blurb: "Burns solid fuels to boil water into Steam.",
  settings: [
    {
      type: "select",
      id: "pressure",
      label: "Pressure tier",
      options: [
        { key: "bronze", label: "Bronze (150 L/s)" },
        { key: "steel", label: "High Pressure (300 L/s)" },
      ],
      defaultKey: "bronze",
    },
    {
      type: "select",
      id: "fuel",
      label: "Solid fuel",
      options: fuelOptions(SOLID_BOILER_FUELS),
      defaultKey: "coal",
    },
    {
      type: "select",
      id: "water",
      label: "Water supply",
      options: [
        { key: "water", label: "Water" },
        { key: "distilled", label: "Distilled Water" },
      ],
      defaultKey: "water",
    },
  ],
  compute(read): PowerModel {
    const steel = read.select("pressure") === "steel";
    const fuel = findFuel(SOLID_BOILER_FUELS, read.select("fuel"));
    const steamPerTick = steel ? 15 : 7.5;
    const burnTicks = Math.max(1, Math.round((fuel.ticksBronze ?? 320) * (steel ? 0.5 : 1)));
    const waterName = read.select("water") === "distilled" ? "Distilled Water" : "Water";
    return {
      euPerTick: 0,
      inputs: [items(fuel.name, 1 / burnTicks), liters(waterName, steamPerTick / 160)],
      outputs: [liters("Steam", steamPerTick)],
      stats: [
        stat("Steam output", `${formatAmount(steamPerTick * 20)} L/s`),
        stat("Burn time", `${burnTicks} ticks / item`),
      ],
    };
  },
};

const smallLiquidBoiler: PowerSourceDefinition = {
  id: "small-liquid-boiler",
  name: "Small Steam Liquid Boiler",
  group: "steam",
  unlock: "LV",
  blurb: "Burns creosote or lava in a high-pressure liquid boiler.",
  settings: [
    {
      type: "select",
      id: "fuel",
      label: "Liquid fuel",
      options: fuelOptions(LIQUID_BOILER_FUELS),
      defaultKey: "creosote",
    },
    {
      type: "select",
      id: "water",
      label: "Water supply",
      options: [
        { key: "water", label: "Water" },
        { key: "distilled", label: "Distilled Water" },
      ],
      defaultKey: "water",
    },
  ],
  compute(read): PowerModel {
    const fuel = findFuel(LIQUID_BOILER_FUELS, read.select("fuel"));
    const steamPerTick = 30;
    const fuelPerTick = 1000 / 240;
    const waterName = read.select("water") === "distilled" ? "Distilled Water" : "Water";
    return {
      euPerTick: 0,
      inputs: [liters(fuel.name, fuelPerTick), liters(waterName, steamPerTick / 160)],
      outputs: [liters("Steam", steamPerTick)],
      stats: [stat("Steam output", `${formatAmount(steamPerTick * 20)} L/s`)],
    };
  },
};

const smallSolarBoiler: PowerSourceDefinition = {
  id: "small-solar-boiler",
  name: "Steam Solar Boiler",
  group: "steam",
  unlock: "ULV",
  blurb: "Sunlight-powered boiler requiring no fuel.",
  settings: [
    {
      type: "select",
      id: "tier",
      label: "Tier",
      options: [
        { key: "simple", label: "Simple (120 L/s)" },
        { key: "high", label: "High Pressure (360 L/s)" },
      ],
      defaultKey: "simple",
    },
  ],
  compute(read): PowerModel {
    const high = read.select("tier") === "high";
    const steamPerTick = high ? 18 : 6;
    return {
      euPerTick: 0,
      inputs: [liters("Water", steamPerTick / 160)],
      outputs: [liters("Steam", steamPerTick)],
      stats: [stat("Steam output", `${formatAmount(steamPerTick * 20)} L/s`)],
      warnings: ["Requires unobstructed sky view during daytime."],
    };
  },
};

interface LargeBoilerSpec {
  id: string;
  name: string;
  unlock: string;
  steamPerTick: number;
  efficiency: number;
}

const LARGE_BOILERS: LargeBoilerSpec[] = [
  { id: "large-bronze-boiler", name: "Large Bronze Boiler", unlock: "LV", steamPerTick: 800, efficiency: 0.5 },
  { id: "large-steel-boiler", name: "Large Steel Boiler", unlock: "MV", steamPerTick: 1800, efficiency: 0.75 },
  { id: "large-titanium-boiler", name: "Large Titanium Boiler", unlock: "HV", steamPerTick: 3200, efficiency: 1.0 },
  { id: "large-tungstensteel-boiler", name: "Large Tungstensteel Boiler", unlock: "EV", steamPerTick: 6400, efficiency: 1.25 },
];

function buildLargeBoiler(spec: LargeBoilerSpec): PowerSourceDefinition {
  return {
    id: spec.id,
    name: spec.name,
    group: "steam",
    unlock: spec.unlock,
    blurb: `Multiblock boiler producing ${formatAmount(spec.steamPerTick * 20)} L/s Steam at peak heat.`,
    settings: [
      {
        type: "select",
        id: "fuel",
        label: "Fuel",
        options: fuelOptions(LARGE_BOILER_FUELS),
        defaultKey: "coke",
      },
      {
        type: "number",
        id: "throttle",
        label: "Throttle",
        min: 10,
        max: 100,
        step: 5,
        defaultValue: 100,
        unit: "%",
      },
      {
        type: "select",
        id: "water",
        label: "Water supply",
        options: [
          { key: "water", label: "Water" },
          { key: "distilled", label: "Distilled Water" },
        ],
        defaultKey: "distilled",
      },
    ],
    compute(read): PowerModel {
      const fuel = findFuel(LARGE_BOILER_FUELS, read.select("fuel"));
      const throttle = Math.max(0.1, Math.min(1, read.number("throttle") / 100));
      const steamPerTick = spec.steamPerTick * throttle;
      const baseEnergyPerUnit =
        fuel.kind === "item" ? (fuel.ticksBronze ?? 320) * 10 : fuel.burnEuEq ?? 4000;
      const fuelRate = (steamPerTick * 0.5) / (baseEnergyPerUnit * spec.efficiency);
      const waterName = read.select("water") === "distilled" ? "Distilled Water" : "Water";
      return {
        euPerTick: 0,
        inputs: [
          fuel.kind === "item" ? items(fuel.name, fuelRate) : liters(fuel.name, fuelRate * 1000),
          liters(waterName, steamPerTick / 160),
        ],
        outputs: [liters("Steam", steamPerTick)],
        stats: [
          stat("Steam output", `${formatAmount(steamPerTick * 20)} L/s`),
          stat("Fuel efficiency", `${formatAmount(spec.efficiency * 100)}%`),
        ],
      };
    },
  };
}

export const steamMakerSources: PowerSourceDefinition[] = [
  smallSolidBoiler,
  smallLiquidBoiler,
  smallSolarBoiler,
  ...LARGE_BOILERS.map(buildLargeBoiler),
];
