import {
  isMoneyCurrency,
  type MoneyCurrency,
} from "@/lib/money/types";

export type FxRates = {
  aedToUsd: number;
  pkrToUsd: number;
};

export const DEFAULT_FX_RATES: FxRates = {
  aedToUsd: 0.272294,
  pkrToUsd: 0.0036,
};

/** Parse a drizzle `numeric` string/number into a finite rate (> 0). */
export function parseFxRate(value: string | number | null | undefined): number {
  if (value == null || value === "") return 1;
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n <= 0) return 1;
  return n;
}

/** FX rate that converts 1 unit of `currency` into USD. */
export function fxRateToUsd(
  currency: MoneyCurrency | string,
  rates: FxRates = DEFAULT_FX_RATES,
): number {
  const code: MoneyCurrency = isMoneyCurrency(currency) ? currency : "USD";
  switch (code) {
    case "USD":
      return 1;
    case "AED":
      return rates.aedToUsd;
    case "PKR":
      return rates.pkrToUsd;
  }
}

/**
 * Convert amount cents in a currency to USD cents using an explicit rate.
 * Rounds half-away-from-zero via Math.round.
 */
export function toUsdCents(amountCents: number, rateToUsd: number): number {
  const rate = parseFxRate(rateToUsd);
  return Math.round(Math.round(amountCents) * rate);
}

/** Convert using settings FX table for the given currency. */
export function convertAmountToUsdCents(
  amountCents: number,
  currency: MoneyCurrency | string,
  rates: FxRates = DEFAULT_FX_RATES,
): number {
  return toUsdCents(amountCents, fxRateToUsd(currency, rates));
}
