import { getVoltageTierForEuT, getVoltageTierIndex, getVoltageTierMaxEuT } from "@/lib/model/tiers";
import type { MachineHandler, Recipe } from "@/lib/model/types";

/**
 * GTCEu Fusion Reactor Mark 1-3 overclocking and startup energy rules.
 * Fusion mark is NOT hatch voltage for ordinary scaling: Mark 1..3 run at
 * LuV / ZPM / UV with startup thresholds 160M / 320M / 640M EU and step at
 * 2x speed / 2x EU/t per mark above the recipe's required mark.
 */
export const FUSION_MACHINES = [
  "Fusion Reactor Computer Mark 1",
  "Fusion Reactor Computer Mark 2",
  "Fusion Reactor Computer Mark 3",
].map((name, i) => ({ name, mark: i + 1 }));

const LEGACY_FUSION_ALIASES = [
  { name: "Fusion Control Computer Mark I", mark: 1 },
  { name: "Fusion Control Computer Mark II", mark: 2 },
  { name: "Fusion Control Computer Mark III", mark: 3 },
];

const TIERS = ["LuV", "ZPM", "UV"] as const;
const STARTUP_LIMITS = [160_000_000, 320_000_000, 640_000_000];
const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-");

const MACHINES_BY_NAME = new Map(
  [...FUSION_MACHINES, ...LEGACY_FUSION_ALIASES].flatMap((machine) => {
    const entry = {
      ...machine,
      tier: TIERS[machine.mark - 1],
      startupLimit: STARTUP_LIMITS[machine.mark - 1],
    };
    return [
      [machine.name.toLowerCase(), entry],
      [slug(machine.name), entry],
    ] as const;
  }),
);

export function getFusionMachine(name: string | undefined) {
  return name ? MACHINES_BY_NAME.get(name.toLowerCase()) : undefined;
}

type FusionRecipe = Partial<
  Pick<
    Recipe,
    "machineType" | "metadata" | "inputs" | "outputs" | "eut" | "durationTicks" | "source" | "power"
  >
>;

export function isFusionRecipe(recipe: FusionRecipe): boolean {
  return (
    !recipe.power &&
    (recipe.source?.recipeMap === "Fusion Reactor" ||
      recipe.machineType === "Fusion Reactor" ||
      !!getFusionMachine(recipe.machineType))
  );
}

export function getFusionStartupEu(recipe: FusionRecipe): number | undefined {
  const exported = recipe.metadata?.fusionStartupEu ?? recipe.metadata?.fusionEuToStart;
  if (typeof exported === "number" && Number.isFinite(exported) && exported >= 0) {
    return exported;
  }
  return undefined;
}

export function getFusionRecipeMark(recipe: FusionRecipe): number | undefined {
  const startup = getFusionStartupEu(recipe);
  if (startup === undefined) return undefined;
  const energyMark = STARTUP_LIMITS.findIndex((limit) => startup <= limit);
  return Math.max(
    energyMark < 0 ? 4 : energyMark + 1,
    getVoltageTierIndex(getVoltageTierForEuT(recipe.eut ?? 0)) - 5,
    1,
  );
}

export function getFusionStats(recipe: FusionRecipe) {
  const machine = getFusionMachine(recipe.machineType);
  if (!machine || recipe.power) return undefined;
  const startup = getFusionStartupEu(recipe);
  const recipeMark = getFusionRecipeMark(recipe);
  const eligible =
    recipeMark !== undefined &&
    recipeMark <= machine.mark &&
    (startup ?? Infinity) <= machine.startupLimit;
  const factor = 2;
  const parallels = 1;
  const poolEuT = getVoltageTierMaxEuT(machine.tier);
  let steps = 0;
  let duration = recipe.durationTicks ?? 1;
  let eut = recipe.eut ?? 0;
  while (eligible && steps < machine.mark - recipeMark! && eut * factor <= poolEuT) {
    steps++;
    duration /= factor;
    eut *= factor;
  }
  return {
    ...machine,
    recipeMark,
    startup,
    eligible,
    factor,
    steps,
    parallels,
    poolEuT,
    durationTicks: duration,
    eut,
  };
}

export function normalizeFusionHandler(
  handler: MachineHandler,
  recipe: FusionRecipe,
): MachineHandler {
  const machine = getFusionMachine(handler.machineType);
  if (!machine || !isFusionRecipe(recipe)) return handler;
  return {
    ...handler,
    kind: "multiblock",
    minimumTier: machine.tier,
    maximumTier: undefined,
    availableTiers: undefined,
    durationTicks: undefined,
    eut: undefined,
    maxParallel: 1,
    perfectOverclock: false,
    machineConfigControls: [],
  };
}
