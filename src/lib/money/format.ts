import {
  isMoneyCurrency,
  type MoneyCurrency,
} from "@/lib/money/types";

const CURRENCY_META: Record<
  MoneyCurrency,
  { symbol: string; code: string }
> = {
  USD: { symbol: "$", code: "USD" },
  AED: { symbol: "AED ", code: "AED" },
  PKR: { symbol: "Rs ", code: "PKR" },
};

/**
 * Format integer cents as a money string (e.g. `$1,234.56`).
 * Amounts are always positive; callers supply the sign if needed.
 */
export function formatMoney(
  cents: number,
  currency: MoneyCurrency | string = "USD",
): string {
  const code: MoneyCurrency = isMoneyCurrency(currency) ? currency : "USD";
  const meta = CURRENCY_META[code];
  const negative = cents < 0;
  const abs = Math.abs(Math.round(cents));
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  const wholeFormatted = whole.toLocaleString("en-US");
  const body = `${wholeFormatted}.${String(frac).padStart(2, "0")}`;
  const formatted =
    code === "USD" ? `${meta.symbol}${body}` : `${meta.symbol}${body}`;
  return negative ? `-${formatted}` : formatted;
}
