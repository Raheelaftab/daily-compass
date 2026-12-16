/**
 * Parse a user-entered dollar amount into integer cents.
 * Accepts `25`, `25.5`, `25.50`, `$25.50`. Returns null if invalid.
 */
export function parseDollarsToCents(value: string | number): number | null {
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value <= 0) return null;
    return Math.round(value * 100);
  }

  const cleaned = value.trim().replace(/^\$/, "").replace(/,/g, "");
  if (!cleaned) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;

  const [wholePart, fracPart = ""] = cleaned.split(".");
  const whole = Number(wholePart);
  if (!Number.isFinite(whole)) return null;
  const frac = (fracPart + "00").slice(0, 2);
  const cents = whole * 100 + Number(frac);
  if (!Number.isInteger(cents) || cents < 1) return null;
  return cents;
}

/**
 * Like `parseDollarsToCents`, but `0` / `0.00` / `$0` is valid and returns 0.
 * Used where 0 is meaningful (e.g. a planned card payment of "nothing").
 */
export function parseDollarsToCentsAllowZero(
  value: string | number,
): number | null {
  if (typeof value === "number") {
    return value === 0 ? 0 : parseDollarsToCents(value);
  }
  const cleaned = value.trim().replace(/^\$/, "").replace(/,/g, "");
  if (/^0+(\.0{1,2})?$/.test(cleaned)) return 0;
  return parseDollarsToCents(value);
}

/** Format cents back to a plain decimal string for form inputs (e.g. `12.50`). */
export function centsToDollarInput(cents: number): string {
  const abs = Math.abs(Math.round(cents));
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  return `${whole}.${String(frac).padStart(2, "0")}`;
}
