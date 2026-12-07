# Machine math (`src/lib/machines`)

Source of truth for machine behaviour is Supersymmetry (`SusyCore`), GTCEu (`GregTech`),
and Gregicality Multiblocks (`GCYM`), documented in `docs/susy-machines-audit.md`.

## The machine table

- `machine-table.ts` holds curated behaviour (speed, EU discount, parallels, overclock
  style, extra `controls`, and hidden bogus controls). It wins over scraped data; machines
  absent from it fall back to the dataset.
- Never add an entry by guessing. Voltage tiers start at ULV = 0 (LV = 1, ..., OpV = 13,
  MAX = 14), and `speed` is a throughput multiplier (duration multiplier is `1 / speed`).
- `ctx.tier(id)` is an option's zero-based position; `ctx.value(id)` is the numeric value
  behind a count knob (such as GCYM `parallelHatch`). Formulas reading counts must use `value`.
- A table machine declaring `speed` or `power` seeds from the recipe's base stats
  (`machineTableSeedsFromBase`) so baked handler multipliers never double-apply.
- For GTCEu coils: `Blast Furnace` / `Electric Blast Furnace` and `Rotary Hearth Furnace`
  expose all 8 GTCEu/SuSy coils (`Cupronickel` 1800 K through `Tritanium` 10800 K) with
  `minimumHeatFromSpecialValue: true` reading `recipe.specialValue`.
- `Pyrolyse Oven`: `0.75x` speed on Cupronickel, `(tier + 1) * 0.5` on higher coils.
- `Oil Cracker` (`Cracker` / `Oil Cracking Unit`): `max(0.5, 1 - tier * 0.1)` EU multiplier.
- `Multi Smelter`: `32 * 2^coilTier` parallels.

## Overclocks and ticks (`src/lib/solver/overclock.ts`)

- Parallels are paid for with power BEFORE overclocks; only leftover voltage buys steps.
- Heat overclocks: `HEAT_OVERCLOCK` entries (`Blast Furnace`, `Rotary Hearth Furnace`) earn
  one perfect overclock per 1800 K of excess and 5% EU discount per 900 K of excess.
- Recipes run in whole ticks. Over one tick GT truncates. Under one tick a multiblock
  banks leftover speed as parallels and a singleblock wastes it (`canSubTick`). A recipe
  with no handlers gets an invented `kind: "single"` placeholder.
- Singleblock tiers come from real catalysts (`availableTiers`). Never interpolate a
  missing tier.

## Hatch power (`src/lib/solver/hatch-input.ts`)

- A fresh multiblock seeds the recipe's minimum tier and full-parallel supply in WHOLE amps.
  A tier change lifts a supply under 1A to 1A (`ampsForNewTier`).
- Switching single <-> multi keeps the voltage (`carryMachineVoltage`): single to multi is
  one 1A hatch at the single's tier, floored at the recipe's draw tier; never rerun the
  full-parallel seed on a switch.

## Specific machines

- Fusion (`fusion.ts`): GTCEu Mark 1-3 (`Fusion Reactor Computer Mark 1/2/3`, fixed LuV /
  ZPM / UV tiers, 160M / 320M / 640M EU startup limits, 2x/2x half-perfect overclocking capped
  by controller mark minus recipe mark, 1 parallel). Reads `metadata.fusionEuToStart` (with
  legacy `fusionStartupEu` fallback) and accepts legacy Mark I-III controller aliases.
- SuSy pure-parallel multis (`Arc Furnace Complex` 256x, `Metallurgical Converter` 64x,
  `Injection Molder` 16x): `pureParallel: true` keeps EU/t at 1x regardless of parallel count.
- Steam multiblocks (`Steam Grinder`, `Steam Oven`, `Large Steam Hammer`, `Log Washer`):
  GTCEu/SuSy `SteamMultiWorkable` with 8 parallels, no overclocking, `1.5x` duration
  (`speed: 1 / 1.5`), billing `min(32, ceil(EUt * 1.33)) * 2` L/t steam per parallel in
  `getNodeSteamReport`.
- GCYM multiblocks (`Large Maceration Tower`, `Large Arc Smelter`, etc.): configurable
  `Parallel Control Hatch` (1 / 4 / 16 / 64 / 256).
- Exam tests: `machine-table.test.ts`, `susy-machines.test.ts`, `fusion.test.ts`.
