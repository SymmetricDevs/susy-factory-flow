/**
 * Curated machine behaviour: what each multiblock (and special singleblock)
 * does to a recipe.
 *
 * A recipe export carries ingredients, duration and EU/t, but not the
 * machine's structural modifiers (coil speed/heat/discounts, parallel hatches,
 * pure-parallel logic, or perfect overclocks). Those rules are codified here
 * for Supersymmetry (SuSy), GTCEu, and Gregicality Multiblocks (GCYM).
 *
 * Machines absent from this table keep the dataset's values, so partial
 * coverage is safe. Add entries only once verified; do not guess.
 */
import type { MachineConfigControl } from "@/lib/model/types";

/**
 * How a machine spends each step of spare voltage.
 *
 *   - A perfect step divides duration by `multiplier` and multiplies EU/t by
 *     the same (usually 4), so total energy is unchanged.
 *   - A normal step (the GTCEu default) halves duration and quadruples EU/t,
 *     so the recipe costs twice the energy.
 *
 * Perfect steps come first, up to `maxPerfect`, then normal ones up to
 * `maxNormal`. `{ maxPerfect: 0, maxNormal: 0 }` cannot overclock.
 */
export interface OverclockRule {
  maxPerfect: number;
  maxNormal: number;
  /** Speed factor of a perfect step: what duration is divided by. */
  multiplier: number;
  /**
   * EU/t factor of a perfect step when it differs from the speed factor
   * (default `multiplier`).
   */
  euMultiplier?: number;
}

export const OVERCLOCK = {
  /** 2x speed for 4x EU/t on every step. */
  normal: (): OverclockRule => ({ maxPerfect: 0, maxNormal: Infinity, multiplier: 4 }),
  /** 4x speed for 4x EU/t, total energy unchanged. */
  perfect: (maxPerfect = Infinity, multiplier = 4): OverclockRule => ({
    maxPerfect,
    maxNormal: 0,
    multiplier,
  }),
  /** Perfect while they last, then normal. */
  perfectThenNormal: (maxPerfect = Infinity): OverclockRule => ({
    maxPerfect,
    maxNormal: Infinity,
    multiplier: 4,
  }),
  /** Duration divided by `speedFactor`, EU/t times 4, on every step. */
  custom: (speedFactor: number): OverclockRule => ({
    maxPerfect: Infinity,
    maxNormal: 0,
    multiplier: speedFactor,
    euMultiplier: 4,
  }),
  /** Extra voltage buys nothing. */
  none: (): OverclockRule => ({ maxPerfect: 0, maxNormal: 0, multiplier: 4 }),
} as const;

/**
 * Blast furnace family. Coil heat above the recipe's required heat buys perfect
 * overclocks, then normal ones. `overclock.ts` resolves this because only it
 * knows the recipe's heat requirement.
 */
export const HEAT_OVERCLOCK = "heat" as const;

export type OverclockSpec = OverclockRule | typeof HEAT_OVERCLOCK;

export interface MachineContext {
  /**
   * Zero-based index of the selected tier for one of our machine config
   * controls, e.g. `tier("heatingCoil")` is 0 for cupronickel and 3 for RTM Alloy.
   * Returns 0 when the recipe carries no such control.
   */
  tier: (controlId: string) => number;
  /**
   * Numeric value behind a count knob (e.g. `value("parallelHatch")` is 64).
   */
  value: (controlId: string) => number;
  /**
   * Voltage tier ordinal of the tier the machine runs at, counting ULV as 0
   * and LV as 1.
   */
  voltageTier: number;
  /** Voltage tier ordinal of the recipe's own EU/t draw, when available. */
  recipeVoltageTier?: number;
  /** The recipe's special value (e.g. EBF temperature in K). */
  recipeSpecialValue?: number;
  /** Original recipe map, retained when a handler replaces the machine name. */
  recipeMap?: string;
}

type Coefficient = number | ((ctx: MachineContext) => number);

export interface MachineBehaviour {
  /** A source-verified machine-specific whole/sub-tick rounding rule. */
  quantiseDuration?: (durationTicks: number) => number;
  /** Throughput multiplier: 2 means the recipe finishes in half the time. */
  speed?: Coefficient;
  /** EU/t multiplier applied before parallels. */
  power?: Coefficient;
  /** Parallels the structure offers, before the voltage has to pay for them. */
  parallels?: Coefficient;
  overclock: OverclockSpec | ((ctx: MachineContext) => OverclockSpec);
  /**
   * Marks a singleblock family. Singleblock overclocks are capped by voltage
   * tier as well as by power, and stop at the 1-tick floor instead of banking
   * sub-tick speed as parallels.
   */
  kind?: "single";
  /**
   * SuSy `SuSyParallelLogic.pureParallelRecipe`: runs up to `parallels` ops in
   * one cycle without multiplying EU/t or recipe duration, and without
   * capping structural parallels by available EU headroom.
   */
  pureParallel?: boolean;
  /**
   * Amps the machine works with, giving it `tier voltage x amperage` EU/t to
   * count overclocks against.
   */
  amperage?: number;
  /** Whether the machine reads the sum of every hatch's full rating. */
  fullPowerPool?: boolean;
  /** Whether recipes above the hatch tier can start. */
  unlimitedTierSkip?: boolean;
  /**
   * How a HEAT_OVERCLOCK machine computes its machine heat. See `heat.ts`.
   */
  heat?: {
    /** +100 K per voltage tier above MV. */
    voltageBonus?: boolean;
    /** Coil heat multiplier. */
    coilHeatMultiplier?: number;
    /** The 5% EU discount per 900 K of excess; default on. */
    discount?: boolean;
  };
  /** Config controls synthesized for machines whose recipe export lacks them. */
  controls?: MachineConfigControl[];
  /** Normalize legacy settings before UI and solver read controls. */
  normalizeConfig?: (settings: Record<string, string>) => Record<string, string>;
  /** Structural recipe gate independent of how much power the hatches supply. */
  recipeGate?: (ctx: MachineContext) => string | undefined;
  /** Structural cap on working voltage, before multiplying by supplied amps. */
  inputVoltageTierLimit?: (settings: Record<string, string>) => number;
  /** The controller's unlock tier is not a minimum energy-hatch voltage. */
  recipeTierFromBase?: boolean;
  /** Dataset control ids to drop for this machine. */
  hidesControls?: string[];
  /** Alternate names for the same controller/machine family. */
  aliases?: string[];
  /** Optional caveat note shown for simplified mechanics. */
  note?: string;
}

export function resolveCoefficient(
  coefficient: Coefficient | undefined,
  ctx: MachineContext,
  fallback: number,
): number {
  if (coefficient === undefined) {
    return fallback;
  }
  return typeof coefficient === "function" ? coefficient(ctx) : coefficient;
}

const COIL = "heatingCoil";
const PARALLEL_HATCH = "parallelHatch";

function countControl(
  id: string,
  label: string,
  values: number[],
  defaultIndex = 0,
): MachineConfigControl {
  return {
    id,
    label,
    minimumKey: String(values[0]),
    defaultKey: String(values[defaultIndex] ?? values[0]),
    tiers: values.map((value) => ({
      key: String(value),
      label: `${value}`,
      resource: {
        kind: "item" as const,
        id: `factoryflow:machine_config/${slug(id)}_${value}`,
        amount: 1,
        displayName: `${label}: ${value}`,
        tooltip: [label],
        consumed: false,
      },
    })),
  };
}

function slug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

const PARALLEL_HATCH_CONTROL: MachineConfigControl = countControl(
  PARALLEL_HATCH,
  "Parallel Control Hatch",
  [1, 4, 16, 64, 256],
);

/**
 * GTCEu / SuSy heating coil tiers and their heat ratings in Kelvin.
 */
const HEATING_COIL_TIERS: Array<[key: string, label: string, heat: number, block: string]> = [
  ["cupronickel", "Cupronickel", 1800, "gregtech:wire_coil"],
  ["kanthal", "Kanthal", 2700, "gregtech:wire_coil@2"],
  ["nichrome", "Nichrome", 3600, "gregtech:wire_coil@1"],
  ["rtm_alloy", "RTM Alloy", 4500, "gregtech:wire_coil@3"],
  ["hss_g", "HSS-G", 5400, "gregtech:wire_coil@4"],
  ["naquadah", "Naquadah", 7200, "gregtech:wire_coil@5"],
  ["trinium", "Trinium", 9001, "gregtech:wire_coil@6"],
  ["tritanium", "Tritanium", 10800, "gregtech:wire_coil@7"],
];

const COIL_HEATS = HEATING_COIL_TIERS.map(([, , heat]) => heat);

const HEATING_COIL_CONTROL: MachineConfigControl = {
  id: COIL,
  label: "Heating Coil",
  minimumKey: "cupronickel",
  defaultKey: "cupronickel",
  tiers: HEATING_COIL_TIERS.map(([key, label, heat, block]) => ({
    key,
    label,
    heat,
    resource: {
      kind: "item" as const,
      id: block,
      amount: 1,
      displayName: `${label} Coil Block`,
      tooltip: ["Heating coil tier", `Heat capacity: ${heat} K`],
      consumed: false,
    },
  })),
};

const EBF_COIL_CONTROL: MachineConfigControl = {
  ...HEATING_COIL_CONTROL,
  minimumHeatFromSpecialValue: true,
};

const GCYM_PARALLEL_BEHAVIOUR: MachineBehaviour = {
  overclock: OVERCLOCK.normal(),
  parallels: (c) => c.value(PARALLEL_HATCH),
  controls: [PARALLEL_HATCH_CONTROL],
};

const STEAM_MULTI_WORKABLE: MachineBehaviour = {
  overclock: OVERCLOCK.none(),
  parallels: 8,
  speed: 1 / 1.5,
};

const MACHINES: Record<string, MachineBehaviour> = {
  // -- Core GTCEu multiblocks -----------------------------------------------
  "Blast Furnace": {
    overclock: HEAT_OVERCLOCK,
    heat: { voltageBonus: true },
    controls: [EBF_COIL_CONTROL],
    recipeGate: (c) => {
      const requiredHeat = c.recipeSpecialValue ?? 0;
      const coilHeat = COIL_HEATS[Math.min(c.tier(COIL), COIL_HEATS.length - 1)] ?? 0;
      const machineHeat = coilHeat + 100 * Math.max(0, c.voltageTier - 2);
      return machineHeat < requiredHeat
        ? `This recipe requires ${requiredHeat} K of heat; the selected coil and voltage provide ${machineHeat} K.`
        : undefined;
    },
    aliases: ["Electric Blast Furnace"],
  },
  "Large Chemical Reactor": {
    overclock: OVERCLOCK.perfect(),
    hidesControls: [COIL],
  },
  "Pyrolyse Oven": {
    overclock: OVERCLOCK.normal(),
    speed: (c) => (c.tier(COIL) === 0 ? 0.75 : (c.tier(COIL) + 1) * 0.5),
    controls: [HEATING_COIL_CONTROL],
  },
  "Oil Cracker": {
    overclock: OVERCLOCK.normal(),
    aliases: ["Oil Cracking Unit", "Cracker", "Cracking Unit"],
    power: (c) => Math.max(0.5, 1 - c.tier(COIL) * 0.1),
    controls: [HEATING_COIL_CONTROL],
  },
  "Multi Smelter": {
    overclock: OVERCLOCK.normal(),
    parallels: (c) => 32 * Math.pow(2, c.tier(COIL)),
    controls: [HEATING_COIL_CONTROL],
  },
  "Alloy Blast Smelter": { overclock: OVERCLOCK.normal() },
  "Primitive Blast Furnace": {
    overclock: OVERCLOCK.none(),
    aliases: ["Bricked Blast Furnace"],
  },
  "Coke Oven": { overclock: OVERCLOCK.none() },
  "Distillation Tower": { overclock: OVERCLOCK.normal() },
  "Implosion Compressor": { overclock: OVERCLOCK.normal() },
  "Vacuum Freezer": { overclock: OVERCLOCK.normal() },
  "Assembly Line": { overclock: OVERCLOCK.normal() },
  "Research Station": { overclock: OVERCLOCK.normal(), aliases: ["Research station"] },

  // -- Special singleblocks -------------------------------------------------
  "Arc Furnace": {
    kind: "single",
    overclock: OVERCLOCK.normal(),
    power: 3,
    amperage: 3,
  },
  "Auto Workbench": {
    kind: "single",
    overclock: OVERCLOCK.perfect(3),
  },

  // -- Supersymmetry (SuSy-Core) verified multiblocks -----------------------
  // Perfect overclockers (MultiblockRecipeLogic(..., true) / FluidRender(..., true))
  "Coking Tower": { overclock: OVERCLOCK.perfect() },
  "Electrolytic Cell": { overclock: OVERCLOCK.perfect() },
  "Fluidized Bed Reactor": { overclock: OVERCLOCK.perfect() },
  "Multi Stage Flash Distiller": {
    overclock: OVERCLOCK.perfect(),
    aliases: ["Multi-Stage Flash Distiller", "Multi Stage Flash Distillation"],
  },
  Blender: { overclock: OVERCLOCK.perfect() },
  Clarifier: { overclock: OVERCLOCK.perfect() },
  "Froth Flotation Tank": {
    overclock: OVERCLOCK.perfect(),
    aliases: ["Froth Flotation"],
  },
  "Scrap Recycler": { overclock: OVERCLOCK.perfect() },
  "Mining Drill": { overclock: OVERCLOCK.perfect() },
  "Large Fluid Pump": { overclock: OVERCLOCK.perfect(), parallels: 256 },

  // Pure parallels (SuSyParallelLogic.pureParallelRecipe: 1x EU/t regardless of parallel count)
  "Arc Furnace Complex": { overclock: OVERCLOCK.normal(), parallels: 256, pureParallel: true },
  "Metallurgical Converter": { overclock: OVERCLOCK.normal(), parallels: 64, pureParallel: true },
  "Injection Molder": { overclock: OVERCLOCK.normal(), parallels: 16, pureParallel: true },

  // Standard SuSy parallel multiblocks
  "Attrition Scrubber": { overclock: OVERCLOCK.normal(), parallels: 32 },
  "Ball Mill": { overclock: OVERCLOCK.normal(), parallels: 32 },
  "Eccentric Roll Crusher": { overclock: OVERCLOCK.normal(), parallels: 32 },
  "Industrial Sifter": { overclock: OVERCLOCK.normal(), parallels: 16 },
  "Mixer Settler": {
    overclock: OVERCLOCK.normal(),
    parallels: 16,
    aliases: ["Mixer Settler V2"],
  },

  // SuSy & GTCEu steam multiblocks (SteamMultiWorkable: 8 parallels, no OC, 1.5x duration)
  "Steam Grinder": STEAM_MULTI_WORKABLE,
  "Large Steam Hammer": STEAM_MULTI_WORKABLE,
  "Log Washer": STEAM_MULTI_WORKABLE,
  "Steam Oven": STEAM_MULTI_WORKABLE,

  // SuSy no-energy and primitive multiblocks (no overclocking)
  Condenser: { overclock: OVERCLOCK.none() },
  "Heat Exchanger": { overclock: OVERCLOCK.none() },
  "Reverberatory Furnace": { overclock: OVERCLOCK.none() },
  "Primitive Smelter": { overclock: OVERCLOCK.none() },
  "Coagulation Tank": { overclock: OVERCLOCK.none() },
  "Cupola Furnace": { overclock: OVERCLOCK.none() },
  "Heat Radiator": { overclock: OVERCLOCK.none() },

  // SuSy standard electric multiblocks (normal 2x/4x OC, 1 parallel)
  "Advanced Arc Furnace": { overclock: OVERCLOCK.normal() },
  "Catalytic Reformer": { overclock: OVERCLOCK.normal() },
  "Polymerization Tank": { overclock: OVERCLOCK.normal() },
  "Pressure Swing Adsorber": {
    overclock: OVERCLOCK.normal(),
    aliases: ["Pressure Swing Adsorption"],
  },
  "Reaction Furnace": { overclock: OVERCLOCK.normal() },
  "Fermentation Vat": {
    overclock: OVERCLOCK.normal(),
    aliases: ["Vat Fermentation"],
  },
  "Ore Sorter": { overclock: OVERCLOCK.normal() },
  "Gravity Separator": { overclock: OVERCLOCK.normal() },
  Quencher: { overclock: OVERCLOCK.normal() },
  "Magnetic Refrigerator": { overclock: OVERCLOCK.normal() },
  "Rotary Kiln": { overclock: OVERCLOCK.normal(), aliases: ["Rotary Kiln (Old)"] },
  "Sintering Oven": { overclock: OVERCLOCK.normal() },
  "Induction Furnace": { overclock: OVERCLOCK.normal() },
  "Precise Milling Machine": { overclock: OVERCLOCK.normal() },
  "Curtain Coater": { overclock: OVERCLOCK.normal() },
  "Gas Atomizer": { overclock: OVERCLOCK.normal() },
  "Large Weapons Factory": { overclock: OVERCLOCK.normal() },
  "Layup Machine": { overclock: OVERCLOCK.normal() },
  "Hot Isostatic Press": { overclock: OVERCLOCK.normal() },
  "Natural Draft Cooling Tower": { overclock: OVERCLOCK.normal() },
  "Vacuum Distillation Tower": { overclock: OVERCLOCK.normal() },
  "High Temperature Distillation Tower": { overclock: OVERCLOCK.normal() },
  "Sieve Distillation Tower": { overclock: OVERCLOCK.normal() },
  "Low Pressure Cryogenic Distillation Plant": { overclock: OVERCLOCK.normal() },
  "High Pressure Cryogenic Distillation Plant": { overclock: OVERCLOCK.normal() },
  "Single Column Cryogenic Distillation Plant": { overclock: OVERCLOCK.normal() },

  // GTCEu & GCYM multiblocks (Parallel Control Hatch: 1 / 4 / 16 / 64 / 256)
  "Processing Array": { overclock: OVERCLOCK.normal(), parallels: 16 },
  "Advanced Processing Array": { overclock: OVERCLOCK.normal(), parallels: 64 },
  "Large Maceration Tower": GCYM_PARALLEL_BEHAVIOUR,
  "Large Arc Smelter": GCYM_PARALLEL_BEHAVIOUR,
  "Large Assembling Factory": GCYM_PARALLEL_BEHAVIOUR,
  "Large Autoclave Chamber": GCYM_PARALLEL_BEHAVIOUR,
  "Large Material Press": GCYM_PARALLEL_BEHAVIOUR,
  "Large Brewing Vat": GCYM_PARALLEL_BEHAVIOUR,
  "Large Centrifuge Unit": GCYM_PARALLEL_BEHAVIOUR,
  "Large Chemical Bath": GCYM_PARALLEL_BEHAVIOUR,
  "Large Extracting Machine": GCYM_PARALLEL_BEHAVIOUR,
  "Large Cutting Machine": GCYM_PARALLEL_BEHAVIOUR,
  "Large Fractionating Distillery": GCYM_PARALLEL_BEHAVIOUR,
  "Large Electrolysis Plant": GCYM_PARALLEL_BEHAVIOUR,
  "Large Electromagnet": GCYM_PARALLEL_BEHAVIOUR,
  "Large Extrusion Machine": GCYM_PARALLEL_BEHAVIOUR,
  "Large Solidification Array": GCYM_PARALLEL_BEHAVIOUR,
  "Large Mixing Vessel": GCYM_PARALLEL_BEHAVIOUR,
  "Large Packaging Machine": GCYM_PARALLEL_BEHAVIOUR,
  "Large Engraving Machine": GCYM_PARALLEL_BEHAVIOUR,
  "Large Sifting Funnel": GCYM_PARALLEL_BEHAVIOUR,
  "Large Wire Factory": GCYM_PARALLEL_BEHAVIOUR,
  "Large Circuit Assembler": GCYM_PARALLEL_BEHAVIOUR,
  "Bulk Blast Chiller": GCYM_PARALLEL_BEHAVIOUR,
  "Rotary Hearth Furnace": {
    overclock: HEAT_OVERCLOCK,
    heat: { voltageBonus: true },
    parallels: (c) => c.value(PARALLEL_HATCH),
    controls: [PARALLEL_HATCH_CONTROL, EBF_COIL_CONTROL],
  },
};

const BY_NAME = new Map<string, MachineBehaviour>();
for (const [name, behaviour] of Object.entries(MACHINES)) {
  BY_NAME.set(normalizeMachineName(name), behaviour);
  for (const alias of behaviour.aliases ?? []) {
    BY_NAME.set(normalizeMachineName(alias), behaviour);
  }
}

export function getMachineBehaviour(machineType: string | undefined): MachineBehaviour | undefined {
  return machineType ? BY_NAME.get(normalizeMachineName(machineType)) : undefined;
}

/**
 * True when the table states this machine's speed or power itself so dataset
 * handler values are not stacked on top of curated coefficients.
 */
export function machineTableSeedsFromBase(machineType: string | undefined): boolean {
  const behaviour = getMachineBehaviour(machineType);
  return (
    behaviour !== undefined && (behaviour.speed !== undefined || behaviour.power !== undefined)
  );
}

/** Config knobs this machine contributes on top of whatever the dataset carries. */
export function getMachineTableControls(machineType: string | undefined): MachineConfigControl[] {
  return getMachineBehaviour(machineType)?.controls ?? [];
}

/** Dataset control ids this machine does not actually have. */
export function getMachineHiddenControlIds(machineType: string | undefined): string[] {
  return getMachineBehaviour(machineType)?.hidesControls ?? [];
}

/** Resolves the overclock rule, which for the heat machines depends on the recipe. */
export function resolveOverclockSpec(
  behaviour: MachineBehaviour | undefined,
  ctx: MachineContext,
): OverclockSpec | undefined {
  if (!behaviour) {
    return undefined;
  }
  return typeof behaviour.overclock === "function" ? behaviour.overclock(ctx) : behaviour.overclock;
}

/** Every machine name the table answers to, for coverage reporting in tests. */
export function machineTableNames(): string[] {
  return Object.keys(MACHINES);
}

/**
 * Every real dataset resource a table-declared control puts on a card (coil
 * blocks). `factoryflow:` ids are synthetic placeholders without dataset icons.
 */
export function machineTableControlResourceIds(): Set<string> {
  const ids = new Set<string>();
  for (const behaviour of Object.values(MACHINES)) {
    for (const control of behaviour.controls ?? []) {
      for (const tier of control.tiers) {
        if (!tier.resource.id.startsWith("factoryflow:")) {
          ids.add(tier.resource.id);
        }
      }
    }
  }
  return ids;
}

export function normalizeMachineName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9^]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
