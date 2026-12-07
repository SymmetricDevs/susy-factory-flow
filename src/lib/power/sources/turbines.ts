import { findFuel, powerPlannerData } from "../planner-data";
import type { PowerModel, PowerSelectOption, PowerSourceDefinition } from "../types";
import { formatAmount, liters, percent, stat } from "./helpers";

const ROTORS = powerPlannerData.rotorTiers;
const GAS_FUELS = powerPlannerData.gasTurbineFuels;
const PLASMA_FUELS = powerPlannerData.plasmaFuels;

const ROTOR_OPTIONS: PowerSelectOption[] = ROTORS.map((rotor) => ({
  key: rotor.key,
  label: `${rotor.name} (${formatAmount(rotor.efficiency * 100)}%, ${formatAmount(rotor.powerMultiplier)}x)`,
}));

const GAS_OPTIONS: PowerSelectOption[] = GAS_FUELS.map((fuel) => ({
  key: fuel.id,
  label: fuel.name,
}));

const PLASMA_OPTIONS: PowerSelectOption[] = PLASMA_FUELS.map((plasma) => ({
  key: plasma.id,
  label: plasma.name,
}));

const largeSteamTurbine: PowerSourceDefinition = {
  id: "large-steam-turbine",
  name: "Large Steam Turbine",
  group: "turbines",
  unlock: "HV",
  blurb: "GTCEu multiblock steam turbine scaled by rotor material.",
  settings: [
    { type: "select", id: "rotor", label: "Rotor tier", options: ROTOR_OPTIONS, defaultKey: "tungstensteel" },
  ],
  compute(read): PowerModel {
    const rotor = findFuel(ROTORS, read.select("rotor"));
    const euPerTick = 1024 * rotor.powerMultiplier;
    const steamPerTick = euPerTick / (0.3333333333 * rotor.efficiency);
    return {
      euPerTick,
      inputs: [liters("Steam", steamPerTick)],
      outputs: [liters("Exhaust Steam", steamPerTick)],
      stats: [
        stat("Output", `${formatAmount(euPerTick)} EU/t`),
        stat("Rotor efficiency", percent(rotor.efficiency)),
      ],
    };
  },
};

const advancedSteamTurbine: PowerSourceDefinition = {
  id: "advanced-steam-turbine",
  name: "Advanced Steam Turbine",
  group: "turbines",
  unlock: "EV",
  blurb: "SuSy high-pressure steam turbine accepting HP Steam or HP Wet Steam (40 L -> 2,048 EU/t base).",
  settings: [
    {
      type: "select",
      id: "steamKind",
      label: "Steam grade",
      options: [
        { key: "dry", label: "High Pressure Steam" },
        { key: "wet", label: "High Pressure Wet Steam" },
      ],
      defaultKey: "dry",
    },
    { type: "select", id: "rotor", label: "Rotor tier", options: ROTOR_OPTIONS, defaultKey: "tungstensteel" },
  ],
  compute(read): PowerModel {
    const wet = read.select("steamKind") === "wet";
    const rotor = findFuel(ROTORS, read.select("rotor"));
    const euPerTick = 2048 * rotor.powerMultiplier;
    // 40 L / 40 ticks = 1 L/t at 2048 EU/t base.
    const steamPerTick = (euPerTick / 2048) / rotor.efficiency;
    const inputName = wet ? "High Pressure Wet Steam" : "High Pressure Steam";
    const outputName = wet ? "High Pressure Wet Exhaust Steam" : "High Pressure Exhaust Steam";
    return {
      euPerTick,
      inputs: [liters(inputName, steamPerTick)],
      outputs: [liters(outputName, steamPerTick)],
      stats: [
        stat("Output", `${formatAmount(euPerTick)} EU/t`),
        stat("Rotor efficiency", percent(rotor.efficiency)),
        stat("Base density", "2,048 EU/L"),
      ],
    };
  },
};

const largeGasTurbine: PowerSourceDefinition = {
  id: "large-gas-turbine",
  name: "Large Gas Turbine",
  group: "turbines",
  unlock: "IV",
  blurb: "High-output gas turbine burning SuSy fuels with rotor scaling.",
  settings: [
    { type: "select", id: "fuel", label: "Fuel", options: GAS_OPTIONS, defaultKey: "gasoline" },
    { type: "select", id: "rotor", label: "Rotor tier", options: ROTOR_OPTIONS, defaultKey: "tungstensteel" },
  ],
  compute(read): PowerModel {
    const fuel = findFuel(GAS_FUELS, read.select("fuel"));
    const rotor = findFuel(ROTORS, read.select("rotor"));
    const euPerTick = 4096 * rotor.powerMultiplier;
    const fuelPerTick = euPerTick / (fuel.euPerLiter * rotor.efficiency);
    const flueRatio = fuel.amount > 0 ? fuel.flueGasAmount / fuel.amount : 0;
    return {
      euPerTick,
      inputs: [liters(fuel.name, fuelPerTick)],
      outputs: flueRatio > 0 ? [liters("Flue Gas", fuelPerTick * flueRatio)] : [],
      stats: [
        stat("Output", `${formatAmount(euPerTick)} EU/t`),
        stat("Rotor efficiency", percent(rotor.efficiency)),
        stat("Fuel value", `${formatAmount(fuel.euPerLiter)} EU/L`),
      ],
    };
  },
};

const largePlasmaTurbine: PowerSourceDefinition = {
  id: "large-plasma-turbine",
  name: "Large Plasma Turbine",
  group: "turbines",
  unlock: "LuV",
  blurb: "Extracts power from fusion plasma and returns cooled gas or molten metal.",
  settings: [
    { type: "select", id: "plasma", label: "Plasma", options: PLASMA_OPTIONS, defaultKey: "plasma.helium" },
    { type: "select", id: "rotor", label: "Rotor tier", options: ROTOR_OPTIONS, defaultKey: "tungstensteel" },
  ],
  compute(read): PowerModel {
    const plasma = findFuel(PLASMA_FUELS, read.select("plasma"));
    const rotor = findFuel(ROTORS, read.select("rotor"));
    const euPerTick = 8192 * rotor.powerMultiplier;
    const plasmaPerTick = euPerTick / (plasma.euPerLiter * rotor.efficiency);
    return {
      euPerTick,
      inputs: [liters(plasma.name, plasmaPerTick)],
      outputs: [liters(plasma.outputName, plasmaPerTick)],
      stats: [
        stat("Output", `${formatAmount(euPerTick)} EU/t`),
        stat("Rotor efficiency", percent(rotor.efficiency)),
        stat("Plasma density", `${formatAmount(plasma.euPerLiter)} EU/L`),
      ],
    };
  },
};

export const turbineSources: PowerSourceDefinition[] = [
  largeSteamTurbine,
  advancedSteamTurbine,
  largeGasTurbine,
  largePlasmaTurbine,
];
