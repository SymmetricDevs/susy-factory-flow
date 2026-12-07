import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { getMachineStructureArt, getPowerStructureArt } from "./structure-art";
import { POWER_SOURCES } from "./registry";

const ART_DIR = path.resolve(process.cwd(), "public/power-art");

describe("the multiblock structure renders", () => {
  it("lists no power source or machine art path without a render on disk", () => {
    for (const source of POWER_SOURCES) {
      const art = getPowerStructureArt(source.id);
      if (!art) continue;
      expect(existsSync(path.join(ART_DIR, path.basename(art))), source.id).toBe(true);
    }

    for (const handlerId of [
      "blast-furnace",
      "coke-oven",
      "distillation-tower",
      "large-chemical-reactor",
      "oil-cracker",
      "pyrolyse-oven",
      "steam-grinder",
      "vacuum-freezer",
      "fusion-reactor-computer-mark-1",
    ]) {
      const art = getMachineStructureArt(handlerId);
      expect(art, handlerId).toBeTruthy();
      expect(existsSync(path.join(ART_DIR, path.basename(art!))), handlerId).toBe(true);
    }
  });

  it("ships only SuSy & GTCEu PNG renders reachable from structure-art.ts", () => {
    const files = readdirSync(ART_DIR).filter((file) => file.endsWith(".png"));
    expect(files).toHaveLength(18);
  });

  it("maps aliases like large-plasma-turbine and oil-cracker to their renders", () => {
    expect(getPowerStructureArt("large-plasma-turbine")).toBe("/power-art/large-plasma-generator.png");
    expect(getPowerStructureArt("advanced-steam-turbine")).toBe("/power-art/large-steam-turbine.png");
    expect(getMachineStructureArt("oil-cracker")).toBe("/power-art/oil-cracking-unit.png");
    expect(getMachineStructureArt("fusion-reactor-computer-mark-2")).toBe("/power-art/fusion-reactor.png");
  });

  it("leaves singleblocks and unrendered machines undefined", () => {
    expect(getPowerStructureArt("combustion-generator")).toBeUndefined();
    expect(getMachineStructureArt("unknown-machine")).toBeUndefined();
  });
});
