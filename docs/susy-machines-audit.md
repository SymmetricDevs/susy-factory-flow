# SuSy, GTCEu, and GCYM Machine Audit (Overclocks & Parallels)

This audit documents the overclocking, parallelization, and special multiplier mechanics verified directly against the official Java/Groovy/config sources used by Supersymmetry:

- `SymmetricDevs/Supersymmetry` (pack config & Groovy scripts)
- `SymmetricDevs/Susy-Core` (`supersymmetry.common.metatileentities.*`, `supersymmetry.api.*`)
- `GregTechCEu/GregTech` (`gregtech.common.metatileentities.multi.*`, `gregtech.api.recipes.logic.OverclockingLogic`, `MultiblockRecipeLogic`, `HeatingCoilRecipeLogic`)
- `GregTechCEu/gregicality-multiblocks` (`gregicality.multiblocks.*`)

## Global Pack Overclock Config (`Supersymmetry`)

- `config/gregtech/gregtech.cfg` sets `D:overclockDivisor=2.0`: standard overclocks double speed (`2x`) and quadruple EU/t (`4x`) per voltage tier step above the recipe tier (above LV; ULV recipes are billed from LV for overclocking).
- `config/gcym.cfg` sets `B:enableTieredCasings=false`: GCYM tiered voltage casings are disabled globally in SuSy.
- `groovy/postInit/mod/GCYM.groovy` yeets most GCYM casing/vent variants (`unique_casing` 0, 1, 2, 4; `large_multiblock_casing` 0, 1, 2, 4..7, 9..12), and `groovy/prePostInit/ModifyRecipeMaps.groovy` clears `GCYMRecipeMaps.ALLOY_BLAST_RECIPES`. Notice `Large Multiblock Casing` 3 (Stress-Proof), 8 (Nonconducting), and `Unique Casing` 3 (Heat Vent) remain re-recipied in `Superalloys.groovy` for SuSy multiblocks such as the Arc Furnace Complex.

## Perfect Overclock Machines (`4x` speed / `4x` EU/t)

| Machine Name | Mod | Source Class / Logic | Overclock Rule | Notes |
|---|---|---|---|---|
| Large Chemical Reactor | GTCEu | `MetaTileEntityLargeChemicalReactor` -> `MultiblockRecipeLogic(this, true)` | Perfect (`4x` / `4x`) | Coils do not affect speed, EU, or heat. |
| Coking Tower | SuSy-Core | `MetaTileEntityCokingTower` -> `MultiblockRecipeLogic(this, true)` | Perfect (`4x` / `4x`) | `SuSyRecipeMaps.COKING_RECIPES`. |
| Electrolytic Cell | SuSy-Core | `MetaTileEntityElectrolyticCell` -> `MultiblockRecipeLogic(this, true)` | Perfect (`4x` / `4x`) | `SuSyRecipeMaps.ELECTROLYTIC_CELL_RECIPES`. |
| Fluidized Bed Reactor | SuSy-Core | `MetaTileEntityFluidizedBedReactor` -> `ContinuousMultiblockRecipeLogic(this, true)` | Perfect (`4x` / `4x`) | Also supports continuous sub-1-tick parallel scaling. |
| Multi Stage Flash Distiller | SuSy-Core | `MetaTileEntityMultiStageFlashDistiller` -> `MultiblockRecipeLogic(this, true)` | Perfect (`4x` / `4x`) | `SuSyRecipeMaps.MULTI_STAGE_FLASH_DISTILLATION`. |
| Scrap Recycler | SuSy-Core | `MetaTileEntityScrapRecycler` -> `MultiblockRecipeLogic(this, true)` | Perfect (`4x` / `4x`) | `SuSyRecipeMaps.SCRAP_RECYCLER`. |
| Mining Drill | SuSy-Core | `MetaTileEntityMiningDrill` -> `IndustrialDrillWorkableHandler(this, true)` | Perfect (`4x` / `4x`) | `SuSyRecipeMaps.MINING_DRILL_RECIPES`. |
| Large Fluid Pump | SuSy-Core | `MetaTileEntityLargeFluidPump` -> `LargePumpRecipeLogic(this, true)` | Perfect (`4x` / `4x`) | Also has `256` max parallels (`getParallelLimit() = 256`). |
| Blender | SuSy-Core | `MetaTileEntityBlender` extends `FluidRenderRecipeMapMultiBlock(..., true)` | Perfect (`4x` / `4x`) | `FluidRenderMultiblockLogic(true)`. |
| Clarifier | SuSy-Core | `MetaTileEntityClarifier` extends `FluidRenderRecipeMapMultiBlock(..., true)` | Perfect (`4x` / `4x`) | `FluidRenderMultiblockLogic(true)`. |
| Froth Flotation Tank | SuSy-Core | `MetaTileEntityFrothFlotationTank` extends `FluidRenderRecipeMapMultiBlock(..., true)` | Perfect (`4x` / `4x`) | `FluidRenderMultiblockLogic(true)`. |

### Special & Heat Overclockers

| Machine Name | Mod | Source Class / Logic | Overclock & Heat Rule |
|---|---|---|---|
| Fusion Reactor (MK1/MK2/MK3) | GTCEu | `MetaTileEntityFusionReactor$FusionRecipeLogic` | Half-perfect (`PERFECT_HALF_DURATION_FACTOR = 0.5`, `PERFECT_HALF_VOLTAGE_FACTOR = 2.0`), OCs capped at `(reactorTier - fusionRecipeTier)`. |
| Electric Blast Furnace | GTCEu | `MetaTileEntityElectricBlastFurnace` -> `HeatingCoilRecipeLogic` | Heat = `coilTemp + 100 * max(0, inputVoltageTier - MV)`. Per `900 K` excess: `0.95x` EU/t; every `1800 K` excess upgrades 1 normal OC to 1 perfect OC (`4x`/`4x`). |
| Rotary Hearth Furnace (Mega Blast Furnace) | GCYM | `MetaTileEntityMegaBlastFurnace` -> `GCYMMultiblockRecipeLogic` + `heatingCoilOverclockingLogic` | Same coil heat + voltage bonus rule as EBF, plus `Parallel Control Hatch` support (`4`/`16`/`64`/`256`). |
| Alloy Blast Smelter | GCYM | `MetaTileEntityAlloyBlastSmelter` -> `HeatingCoilRecipeLogic` | Same coil heat + voltage bonus rule as EBF (`ALLOY_BLAST_RECIPES` cleared in SuSy `ModifyRecipeMaps.groovy`). |

## Parallel Machines

### SuSy-Core Pure Parallel (`SuSyParallelLogic.pureParallelRecipe`)

These multiblocks execute up to `N` parallels **without multiplying EU/t or recipe duration** (`recipeBuilder.EUt(currentRecipe.getEUt())`), limited by output space (`limitByOutputSize`):

| Machine Name | Source Class | Max Parallels | Overclock Rule |
|---|---|---|---|
| Arc Furnace Complex | `MetaTileEntityArcFurnaceComplex` | `256` | Standard (`2x` / `4x`), EU/t stays `1x` regardless of parallel count. |
| Metallurgical Converter | `MetaTileEntityMetallurgicalConverter` | `64` | Standard (`2x` / `4x`), EU/t stays `1x` regardless of parallel count. |
| Injection Molder | `MetaTileEntityInjectionMolder` | `16` | Standard (`2x` / `4x`), EU/t stays `1x` regardless of parallel count. |

### SuSy-Core Standard Parallels

| Machine Name | Source Class | Parallel Rule | Overclock & Special Rule |
|---|---|---|---|
| Large Fluid Pump | `MetaTileEntityLargeFluidPump` | `256` | Perfect OC (`4x` / `4x`). Requires `Y == 64` and matching biome. |
| Attrition Scrubber | `MetaTileEntityAttritionScrubber` | `32` | Standard OC (`2x` / `4x`). |
| Ball Mill | `MetaTileEntityBallMill` | `32` | Standard OC (`2x` / `4x`). |
| Eccentric Roll Crusher | `MetaTileEntityEccentricRollCrusher` | `32` | Standard OC (`2x` / `4x`). |
| Industrial Sifter | `MetaTileEntityIndustrialSifter` | `16` | Standard OC (`2x` / `4x`). |
| Mixer Settler / Mixer Settler V2 | `MetaTileEntityMixerSettler` / `V2` | `16` | Standard OC + duration divided by `atan(cellsOff + 1) * 4 / pi`. |
| Large Steam Hammer | `MetaTileEntitySuSyLargeHammer` | `8` (`SteamMultiWorkable`) | No OC. Fixed `1.33x` EU/t (cap `32` EU/t) and `1.5x` duration (`duration * 1.5`). |
| Log Washer | `MetaTileEntitySuSyLogWasher` | `8` (`LogWasherRecipeLogic`) | No OC. Fixed `min(32, ceil(EUt * 1.33))` EU/t and `1.5x` duration. |
| Greenhouse | `MetaTileEntityGreenhouse` | `cellCount` (variable multiblock length) | Standard OC (`2x` / `4x`). |
| Heat Radiator | `MetaTileEntityHeatRadiator` | `area` (variable radiator area) | No energy (`ParallelableNoEnergyMultiblockRecipeLogic`), no OC. |
| Coagulation Tank | `MetaTileEntityCoagulationTank` | `size` (variable structure length) | Primitive (`NoEnergy`), no OC. |
| Cupola Furnace | `MetaTileEntityCupolaFurnace` | `size` (variable structure size) | Primitive (`NoEnergy`), no OC. |

### SuSy-Core Continuous Singleblocks (`ContinuousMachineMetaTileEntity` / `ContinuousRecipeLogic`)

These singleblock families use `ContinuousRecipeLogic` + `SuSyOverclockingLogic.continuousOverclockingLogic`: when overclocked past `1` tick (`duration < 1t`), they automatically accumulate fractional ticks as sub-tick parallels (`parallelLimit = floor(1 / subTickDuration)`), clamped by output capacity:

- `Continuous Stirred Tank Reactor` (`continuous_stirred_tank_reactor`)
- `Fixed Bed Reactor` (`fixed_bed_reactor`)
- `Trickle Bed Reactor` (`trickle_bed_reactor`)
- `Bubble Column Reactor` (`bubble_column_reactor`)

### SuSy-Core No-Energy / Primitive & Standard Electric Multiblocks

- **No-Energy / Primitive (no OC)**: `Condenser`, `Heat Exchanger`, `Reverberatory Furnace`, `Drone Pad`, `Primitive Smelter`.
- **Ordered Distillation Towers (`MetaTileEntityOrderedDT`, standard OC unless noted)**: `Vacuum Distillation Tower`, `High Temperature Distillation Tower`, `Sieve Distillation Tower`, `Low Pressure Cryogenic Distillation Plant`, `High Pressure Cryogenic Distillation Plant`, `Single Column Cryogenic Distillation Plant`.
- **Standard Electric Multiblocks (normal OC `2x`/`4x`, 1 parallel)**: `Advanced Arc Furnace` ("Industrial Arc Furnace"), `Catalytic Reformer`, `Polymerization Tank`, `Pressure Swing Adsorber`, `Reaction Furnace`, `Fermentation Vat`, `Ore Sorter`, `Gravity Separator`, `Quencher`, `Magnetic Refrigerator`, `Rotary Kiln`, `Rotary Kiln (Old)`, `Sintering Oven`, `Induction Furnace`, `Precise Milling Machine`, `Curtain Coater`, `Gas Atomizer`, `Large Weapons Factory`, `Layup Machine`, `Hot Isostatic Press`, `Natural Draft Cooling Tower`, `Quarry`, `Electric Discharge Machine`, `Lunar Bucket Wheel Excavator`, `Rocket Assembler` (`VA[LuV]`, 1 parallel), `Lunar Launch Complex` (`VA[HV]`, 1 parallel), `Evaporation Pool` (coil tier bonus).

### GTCEu Multiblocks (`GregTech`)

- `Steam Oven` (`MetaTileEntitySteamOven`): `8` parallels (`SteamMultiWorkable`), no OC, `1.5x` base duration / `min(32, ceil(EUt * 1.33))` EU/t.
- `Steam Grinder` (`MetaTileEntitySteamGrinder`): `8` parallels (`SteamMultiWorkable`), no OC, `1.5x` base duration / `min(32, ceil(EUt * 1.33))` EU/t.
- `Processing Array` (`MetaTileEntityProcessingArray`): IV = `16` parallels (`tier == 0`), LuV (`Advanced Processing Array`) = `64` parallels (`tier == 1`); caps OCs at inserted singleblock voltage tier.
- `Multi Smelter` (`MetaTileEntityMultiSmelter`): GTCEu formula is `maxParallel = 32 * heatingCoilLevel`, un-overclocked `EUt = 4 * max(1, (parallel / 8) / heatingCoilDiscount)`, duration `max(1, 256 * parallel / max(1, parallelLimit))`.
- `Pyrolyse Oven` (`MetaTileEntityPyrolyseOven`): Cupronickel (`coilTier == 0`) runs at `75%` speed (`duration * 4/3`); Kanthal+ (`coilTier >= 1`) runs at `(coilTier + 1) * 50%` speed.
- `Cracking Unit` / `Oil Cracker` (`MetaTileEntityCrackingUnit`): Cupronickel (`coilTier == 0`) has `0%` EU discount; each coil above Cupronickel grants `-10%` EU/t (`1.0 - coilTier * 0.1`).
- `Large Chemical Reactor` (`MetaTileEntityLargeChemicalReactor`): Perfect OC (`4x`/`4x`), 1 parallel.
- `Distillation Tower`, `Vacuum Freezer`, `Implosion Compressor`, `Assembly Line`: Standard OC (`2x`/`4x`), 1 parallel.

### GCYM Multiblocks (`GregicalityMultiblocks`)

All `GCYMRecipeMapMultiblockController` machines support a `Parallel Control Hatch` (`MetaTileEntityParallelHatch`):

- IV (`Elite Parallel Control Hatch`): `4` parallels
- LuV (`Master Parallel Control Hatch`): `16` parallels
- ZPM (`Ultimate Parallel Control Hatch`): `64` parallels
- UV (`Super Parallel Control Hatch`): `256` parallels

Applicable non-colliding GCYM machines: `Large Maceration Tower`, `Large Arc Smelter`, `Large Assembling Factory`, `Large Autoclave Chamber`, `Large Material Press`, `Large Brewing Vat`, `Large Centrifuge Unit`, `Large Chemical Bath`, `Large Extracting Machine`, `Large Cutting Machine`, `Large Fractionating Distillery`, `Large Electrolysis Plant`, `Large Electromagnet`, `Large Extrusion Machine`, `Large Solidification Array`, `Large Mixing Vessel`, `Large Packaging Machine`, `Large Engraving Machine`, `Large Sifting Funnel`, `Large Wire Factory`, `Large Circuit Assembler`, `Bulk Blast Chiller`, `Rotary Hearth Furnace` (`Mega Blast Furnace`, with coil heat OC).

## GTCEu vs GT5u (GTNH) Differences Preserved for Compatibility

Existing GTNH entries in `src/lib/machines/machine-table.ts` are pinned against `__fixtures__/reference-coefficients.json` by `machine-table.test.ts`:

- `Pyrolyse Oven`: GT5u uses `50%` speed on Cupronickel (`0.5 * (tier + 1)`); GTCEu uses `75%` (`duration * 4/3`) on Cupronickel.
- `Oil Cracker`: GT5u discounts `10%` starting at Cupronickel (`1 - min(0.5, (tier+1)*0.1)`); GTCEu gives `0%` on Cupronickel and `10% * tier` above.
- `Multi Smelter`: GT5u uses `8 * 2^coilTier` parallels; GTCEu uses `32 * heatingCoilLevel`.
- `Steam Grinder`: GT5u models bronze/steel pressure multipliers (`0.625x` / `1.25x` speed); GTCEu `SteamMultiWorkable` uses `1.5x` duration & `min(32, ceil(EUt * 1.33))` EU/t.

Non-colliding SuSy and GCYM machines are added directly to `MACHINES` in `src/lib/machines/machine-table.ts` without breaking any GTNH compatibility fixtures.
