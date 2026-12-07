import { getVoltageTierForEuT } from "@/lib/model/tiers";
import { findFuel, powerPlannerData } from "../planner-data";
import type { PowerFlowLine, PowerModel, PowerSelectOption, PowerSourceDefinition } from "../types";
import { formatAmount, liters, items, stat } from "./helpers";

const FUSION_PLASMAS = powerPlannerData.fusionPlasmaRecipes;

const FUSION_TIERS = [
  { key: "mk1", label: "Mark 1 (LuV, 160M EU)", mark: 1, startupLimit: 160_000_000, unlock: "LuV" },
  { key: "mk2", label: "Mark 2 (ZPM, 320M EU)", mark: 2, startupLimit: 320_000_000, unlock: "ZPM" },
  { key: "mk3", label: "Mark 3 (UV, 640M EU)", mark: 3, startupLimit: 640_000_000, unlock: "UV" },
] as const;

const FUSION_OPTIONS: PowerSelectOption[] = FUSION_PLASMAS.map((recipe) => ({
  key: recipe.id,
  label: recipe.name,
}));

function requiredMark(startupEu: number, eut: number): number {
  const energyMark = FUSION_TIERS.findIndex((tier) => startupEu <= tier.startupLimit) + 1;
  const voltageOrder = ["ULV", "LV", "MV", "HV", "EV", "IV", "LuV", "ZPM", "UV"];
  const voltageMark = Math.max(1, voltageOrder.indexOf(getVoltageTierForEuT(eut)) - 5);
  return Math.max(energyMark > 0 ? energyMark : 4, voltageMark, 1);
}

const fusionReactor: PowerSourceDefinition = {
  id: "fusion-reactor",
  name: "Fusion Reactor",
  group: "endgame",
  unlock: "LuV",
  blurb: "GTCEu Mark 1-3 reactor fusing light elements into high-energy plasma.",
  settings: [
    {
      type: "select",
      id: "mark",
      label: "Controller",
      options: FUSION_TIERS.map((t) => ({ key: t.key, label: t.label })),
      defaultKey: "mk1",
    },
    {
      type: "select",
      id: "plasma",
      label: "Plasma recipe",
      options: FUSION_OPTIONS,
      defaultKey: "plasma.helium",
    },
    {
      type: "select",
      id: "mode",
      label: "Operation",
      options: [
        { key: "plasma", label: "Plasma output only" },
        { key: "turbine", label: "Direct to Plasma Turbine" },
      ],
      defaultKey: "plasma",
    },
  ],
  compute(read): PowerModel {
    const controller = FUSION_TIERS.find((t) => t.key === read.select("mark")) ?? FUSION_TIERS[0];
    const recipe = findFuel(FUSION_PLASMAS, read.select("plasma"));
    const turbineMode = read.select("mode") === "turbine";

    const neededMark = requiredMark(recipe.startupEu, recipe.eut);
    const eligible = neededMark <= controller.mark;
    const ocSteps = eligible ? controller.mark - neededMark : 0;
    // GTCEu Fusion half-perfect overclock: 2x speed, 2x EU/t per step above recipe mark.
    const factor = Math.pow(2, ocSteps);
    const durationTicks = recipe.durationTicks / factor;
    const drawEuT = recipe.eut * factor;

    const inputs: PowerFlowLine[] = recipe.inputs.map((inp) =>
      inp.kind === "fluid"
        ? liters(inp.name, inp.amount / durationTicks)
        : items(inp.name, inp.amount / durationTicks),
    );

    const plasmaRatePerTick = recipe.output.amount / durationTicks;
    const plasmaFuel = findFuel(powerPlannerData.plasmaFuels, recipe.output.id);
    const grossEuT = plasmaRatePerTick * (plasmaFuel?.euPerLiter ?? 0);
    const netEuT = turbineMode ? grossEuT - drawEuT : -drawEuT;

    const outputs: PowerFlowLine[] = turbineMode
      ? [liters(plasmaFuel.outputName, plasmaRatePerTick)]
      : [liters(recipe.output.name, plasmaRatePerTick)];

    return {
      euPerTick: eligible ? netEuT : 0,
      inputs,
      outputs,
      stats: [
        stat("Controller draw", `${formatAmount(drawEuT)} EU/t`),
        stat("Startup cost", `${formatAmount(recipe.startupEu)} EU`),
        ...(turbineMode
          ? [
              stat("Gross turbine EU/t", formatAmount(grossEuT)),
              stat("Net EU/t", formatAmount(netEuT)),
            ]
          : [stat("Plasma output", `${formatAmount(plasmaRatePerTick * 20)} L/s`)]),
      ],
      warnings: eligible
        ? undefined
        : [`${recipe.name} requires Mark ${neededMark} (${formatAmount(recipe.startupEu)} EU startup).`],
    };
  },
};

export const endgameSources: PowerSourceDefinition[] = [fusionReactor];
