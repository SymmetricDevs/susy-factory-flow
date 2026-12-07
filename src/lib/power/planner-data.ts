/**
 * Typed accessors for Supersymmetry and GTCEu generator data, resource icons,
 * and machine icons built from the active SuSy dataset.
 */
import type { ResourceKind } from "@/lib/model/types";
import rawPlannerData from "./data/power-planner-data.json";
import rawResourceMap from "./data/resource-map.json";
import rawMachineIcons from "./data/machine-icons.json";

export interface GasTurbineFuelEntry {
  id: string;
  name: string;
  amount: number;
  durationTicks: number;
  eut: number;
  flueGasAmount: number;
  euPerLiter: number;
}

export interface PlasmaFuelEntry {
  id: string;
  name: string;
  outputId: string;
  outputName: string;
  durationTicks: number;
  eut: number;
  euPerLiter: number;
}

export interface FusionRecipeIngredient {
  kind: ResourceKind;
  id: string;
  name: string;
  amount: number;
}

export interface FusionRecipeEntry {
  id: string;
  name: string;
  eut: number;
  durationTicks: number;
  startupEu: number;
  inputs: FusionRecipeIngredient[];
  output: {
    id: string;
    name: string;
    amount: number;
  };
}

export interface BoilerFuelEntry {
  key: string;
  name: string;
  kind: "item" | "fluid";
  ticksBronze?: number;
  burnEuEq?: number;
  liquidLitresPerOp: number;
}

export interface RotorTierEntry {
  key: string;
  name: string;
  efficiency: number;
  powerMultiplier: number;
}

export interface PowerPlannerData {
  datasetVersionId: string;
  gasTurbineFuels: GasTurbineFuelEntry[];
  plasmaFuels: PlasmaFuelEntry[];
  fusionPlasmaRecipes: FusionRecipeEntry[];
  boilerFuels: BoilerFuelEntry[];
  rotorTiers: RotorTierEntry[];
}

export const powerPlannerData = rawPlannerData as PowerPlannerData;

export interface PowerResourceRef {
  kind: ResourceKind;
  id: string;
  displayName: string;
  iconPath?: string;
  dominantColor?: string;
}

const resourceMap = (rawResourceMap as { resources: Record<string, PowerResourceRef> }).resources;
const resourceMapByLower = new Map<string, PowerResourceRef>();
for (const [key, value] of Object.entries(resourceMap)) {
  resourceMapByLower.set(key.toLowerCase(), value);
  if (value.id) {
    resourceMapByLower.set(value.id.toLowerCase(), value);
  }
}

export function resolvePowerResource(name: string): PowerResourceRef | undefined {
  return resourceMap[name] ?? resourceMapByLower.get(name.toLowerCase());
}

export interface PowerMachineIcon {
  id: string;
  displayName: string;
  iconPath: string;
  dominantColor?: string;
}

const machineIcons = (rawMachineIcons as unknown as { machines: Record<string, PowerMachineIcon> })
  .machines;

export function getPowerMachineIcon(sourceId: string): PowerMachineIcon | undefined {
  return machineIcons[sourceId];
}

export function findFuel<T extends { id?: string; key?: string; name: string }>(
  table: T[],
  key: string,
): T {
  return table.find((entry) => entry.key === key || entry.id === key || entry.name === key) ?? table[0];
}
