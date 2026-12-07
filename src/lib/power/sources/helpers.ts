import { getVoltageTierMaxEuT, resolveVoltageTier } from "@/lib/model/tiers";
import type { PowerFlowLine, PowerSelectOption, PowerStatLine } from "../types";

export function liters(name: string, ratePerTick: number): PowerFlowLine {
  return { name, perSecond: ratePerTick * 20, unit: "L" };
}

export function items(name: string, ratePerTick: number): PowerFlowLine {
  return { name, perSecond: ratePerTick * 20, unit: "item" };
}

export function stat(label: string, value: string): PowerStatLine {
  return { label, value };
}

/** Compact rate formatting that drops noise decimals without hiding real precision. */
export function formatAmount(value: number): string {
  const abs = Math.abs(value);
  if (abs === 0) return "0";
  if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(2).replace(/\.?0+$/, "")}M`;
  if (abs >= 100) return value.toFixed(1).replace(/\.0$/, "");
  if (abs >= 1) return value.toFixed(2).replace(/\.?0+$/, "");
  if (abs >= 0.01) return value.toFixed(3).replace(/0+$/, "");
  return value.toFixed(4).replace(/0+$/, "");
}

export function percent(value: number): string {
  return `${formatAmount(value * 100)}%`;
}

/** Singleblock GTCEu generator output: exact voltage of its tier in EU/t. */
export function tierPower(tier: string): number {
  return getVoltageTierMaxEuT(resolveVoltageTier(tier, "LV"));
}

export function tierOptions(tiers: readonly string[]): PowerSelectOption[] {
  return tiers.map((tier) => ({
    key: tier,
    label: `${tier} (${formatAmount(tierPower(tier))} EU/t)`,
  }));
}
