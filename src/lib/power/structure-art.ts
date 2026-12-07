/**
 * Pre-rendered 3D multiblock icons placed on generator cards and overlays.
 * Matches only the pruned SuSy & GTCEu PNG assets stored in `public/power-art/`.
 */

const STRUCTURE_ART: Record<string, string> = {
  "large-bronze-boiler": "/power-art/large-bronze-boiler.png",
  "large-steel-boiler": "/power-art/large-steel-boiler.png",
  "large-titanium-boiler": "/power-art/large-titanium-boiler.png",
  "large-tungstensteel-boiler": "/power-art/large-tungstensteel-boiler.png",
  "large-combustion-engine": "/power-art/large-combustion-engine.png",
  "extreme-combustion-engine": "/power-art/extreme-combustion-engine.png",
  "large-steam-turbine": "/power-art/large-steam-turbine.png",
  "advanced-steam-turbine": "/power-art/large-steam-turbine.png",
  "large-gas-turbine": "/power-art/large-gas-turbine.png",
  "large-plasma-turbine": "/power-art/large-plasma-generator.png",
  "large-plasma-generator": "/power-art/large-plasma-generator.png",
  "fusion-reactor": "/power-art/fusion-reactor.png",
};

const MACHINE_ART: Record<string, string> = {
  ...STRUCTURE_ART,
  "blast-furnace": "/power-art/electric-blast-furnace.png",
  "electric-blast-furnace": "/power-art/electric-blast-furnace.png",
  "coke-oven": "/power-art/coke-oven.png",
  "distillation-tower": "/power-art/distillation-tower.png",
  "large-chemical-reactor": "/power-art/large-chemical-reactor.png",
  "oil-cracker": "/power-art/oil-cracking-unit.png",
  "oil-cracking-unit": "/power-art/oil-cracking-unit.png",
  cracker: "/power-art/oil-cracking-unit.png",
  "cracking-unit": "/power-art/oil-cracking-unit.png",
  "pyrolyse-oven": "/power-art/pyrolyse-oven.png",
  "steam-grinder": "/power-art/steam-grinder.png",
  "vacuum-freezer": "/power-art/vacuum-freezer.png",
  "fusion-reactor-computer-mark-1": "/power-art/fusion-reactor.png",
  "fusion-reactor-computer-mark-2": "/power-art/fusion-reactor.png",
  "fusion-reactor-computer-mark-3": "/power-art/fusion-reactor.png",
  "fusion-control-computer-mark-i": "/power-art/fusion-reactor.png",
  "fusion-control-computer-mark-ii": "/power-art/fusion-reactor.png",
  "fusion-control-computer-mark-iii": "/power-art/fusion-reactor.png",
};

export function getPowerStructureArt(sourceId: string | undefined): string | undefined {
  return sourceId ? STRUCTURE_ART[sourceId] : undefined;
}

export function getMachineStructureArt(handlerId: string | undefined): string | undefined {
  return handlerId ? MACHINE_ART[handlerId.toLowerCase()] : undefined;
}
