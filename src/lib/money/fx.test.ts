import { describe, expect, it } from "vitest";

import {
  convertAmountToUsdCents,
  DEFAULT_FX_RATES,
  fxRateToUsd,
  parseFxRate,
  toUsdCents,
} from "./fx";

describe("parseFxRate / fxRateToUsd", () => {
  it("parses numeric strings and rejects non-positive rates", () => {
    expect(parseFxRate("0.272294")).toBeCloseTo(0.272294);
    expect(parseFxRate(0)).toBe(1);
    expect(parseFxRate(-1)).toBe(1);
    expect(parseFxRate(null)).toBe(1);
  });

  it("returns currency rates from settings", () => {
    expect(fxRateToUsd("USD")).toBe(1);
    expect(fxRateToUsd("AED", DEFAULT_FX_RATES)).toBe(DEFAULT_FX_RATES.aedToUsd);
    expect(fxRateToUsd("PKR", DEFAULT_FX_RATES)).toBe(DEFAULT_FX_RATES.pkrToUsd);
  });
});

describe("toUsdCents / convertAmountToUsdCents", () => {
  it("converts with an explicit rate and rounds", () => {
    expect(toUsdCents(10000, 1)).toBe(10000);
    expect(toUsdCents(10000, 0.272294)).toBe(2723);
  });

  it("converts via currency settings", () => {
    expect(convertAmountToUsdCents(10000, "USD")).toBe(10000);
    expect(convertAmountToUsdCents(10000, "AED")).toBe(2723);
  });
});
