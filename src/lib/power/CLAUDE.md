# Power generation (`src/lib/power`)

- Generator cards model Supersymmetry (`Thermodynamics.groovy` + `0.2.0.5` dataset recipes)
  and GTCEu multiblocks/singleblocks across 6 groups:
  - `burners`: Singleblock Combustion Generator (`1x`), Low & High Temperature Fuel Cells (`2x` with Oxygen).
  - `turbines`: Steam Turbine (`0.33 EU/L`), Gas Turbine (all 28 SuSy turbine fuels -> Flue Gas),
    Large Steam Turbine, Advanced Steam Turbine (`hp_steam` / `hp_wet_steam`), Large Gas Turbine,
    and Large Plasma Turbine (8 plasmas).
  - `steam`: Small Solid/Liquid/Solar Boilers and Large Bronze/Steel/Titanium/Tungstensteel Boilers.
  - `engines`: SuSy Internal Combustion Generator, GTCEu Large Combustion Engine, Extreme Combustion Engine.
  - `passive`: Monocrystalline Silicon Solar Panel and Multi-Junction Solar Panel.
  - `endgame`: GTCEu Fusion Reactor Mark 1-3 (plasma output or direct turbine coupling).
- Resource icons and machine icons come from `data/resource-map.json` and `data/machine-icons.json`
  built against `/datasets/susy/<version>/`.
- `PowerFlowLine` uses `{ name, perSecond, unit: "L" | "item" }` (where `helpers.ts` `liters()` /
  `items()` convert per-tick inputs to per-second).
- EU is a wireable resource (`POWER_EU_RESOURCE`, search clause `POWER_EU_CLAUSE_ID = "susy-power:eu"`).
- On load, `resynthesizePowerRecipes` runs before `dropCrossFormConnections` so power cards
  keep their fuel wires; cloned power cards remint their owned recipe.
- Exam tests: `power.test.ts`, `power-chain.test.ts`, `power-retarget.test.ts`, `structure-art.test.ts`.
