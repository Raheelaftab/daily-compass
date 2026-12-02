import { createHash } from "node:crypto";

import { parseDollarsToCents } from "@/lib/money/amount";

/** Column headers that look like bank account / card / routing numbers — never import. */
const ACCOUNT_NUMBER_HEADER_RE =
  /account\s*(number|#|no\.?)|acct\s*#|card\s*(number|#)|routing|iban|swift|sort\s*code|account\s*id/i;

/** Cell values that look like long account/card numbers (not ISO dates). */
const ACCOUNT_NUMBER_VALUE_RE = /^[\d\s-]{9,}$/;

export function isAccountNumberHeader(header: string): boolean {
  return ACCOUNT_NUMBER_HEADER_RE.test(header.trim());
}

export function looksLikeAccountNumberValue(value: string): boolean {
  const cleaned = value.trim();
  if (!cleaned) return false;
  if (/^\d{4}-\d{2}-\d{2}$/.test(cleaned)) return false;
  // Require enough digits to be an account/card-like id
  const digits = cleaned.replace(/\D/g, "");
  if (digits.length < 9) return false;
  return ACCOUNT_NUMBER_VALUE_RE.test(cleaned);
}

/** Drop columns that are account-number shaped (by header or consistently numeric IDs). */
export function dropAccountNumberColumns(
  headers: string[],
  rows: string[][],
): { headers: string[]; rows: string[][] } {
  const keepIdx: number[] = [];
  for (let i = 0; i < headers.length; i++) {
    const header = headers[i] ?? "";
    if (isAccountNumberHeader(header)) continue;
    // Drop if every non-empty value looks like an account number
    const values = rows
      .map((r) => (r[i] ?? "").trim())
      .filter((v) => v.length > 0);
    if (
      values.length > 0 &&
      values.every((v) => looksLikeAccountNumberValue(v))
    ) {
      continue;
    }
    keepIdx.push(i);
  }
  return {
    headers: keepIdx.map((i) => headers[i]!),
    rows: rows.map((row) => keepIdx.map((i) => row[i] ?? "")),
  };
}

export type CsvColumnMapping = {
  date: string;
  description: string;
  amount: string | null;
  debit: string | null;
  credit: string | null;
  category: string | null;
};

export type MappedCsvRow = {
  date: string;
  description: string;
  amountCents: number;
  kind: "income" | "expense";
  categoryHint: string | null;
  importHash: string;
  duplicate: boolean;
};

/**
 * Parse a signed / absolute amount cell into cents.
 * Returns null if invalid.
 */
export function parseCsvAmountCell(raw: string): number | null {
  const cleaned = raw.trim().replace(/,/g, "").replace(/^\$/, "");
  if (!cleaned) return null;
  const negative = cleaned.startsWith("(") && cleaned.endsWith(")");
  const body = negative
    ? cleaned.slice(1, -1)
    : cleaned.replace(/^\+/, "").replace(/^-/, "");
  const cents = parseDollarsToCents(body);
  if (cents == null) return null;
  if (negative || cleaned.startsWith("-")) return -cents;
  return cents;
}

/**
 * Map raw amount / debit / credit into positive cents + kind.
 * invert=true flips expense/income (credit cards).
 */
export function mapDebitCreditAmount(input: {
  amountRaw: string | null;
  debitRaw: string | null;
  creditRaw: string | null;
  invert: boolean;
}): { amountCents: number; kind: "income" | "expense" } | null {
  const { amountRaw, debitRaw, creditRaw, invert } = input;

  if (debitRaw != null && debitRaw.trim() !== "") {
    const debit = parseCsvAmountCell(debitRaw);
    if (debit == null || debit === 0) return null;
    const amountCents = Math.abs(debit);
    const kind: "income" | "expense" = invert ? "income" : "expense";
    return { amountCents, kind };
  }

  if (creditRaw != null && creditRaw.trim() !== "") {
    const credit = parseCsvAmountCell(creditRaw);
    if (credit == null || credit === 0) return null;
    const amountCents = Math.abs(credit);
    const kind: "income" | "expense" = invert ? "expense" : "income";
    return { amountCents, kind };
  }

  if (amountRaw == null || amountRaw.trim() === "") return null;
  const signed = parseCsvAmountCell(amountRaw);
  if (signed == null || signed === 0) return null;

  let kind: "income" | "expense" = signed < 0 ? "expense" : "income";
  if (invert) kind = kind === "expense" ? "income" : "expense";
  return { amountCents: Math.abs(signed), kind };
}

/** Normalize date cells to YYYY-MM-DD when possible. */
export function normalizeCsvDate(raw: string): string | null {
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;

  // M/D/YYYY or MM/DD/YYYY
  const us = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (us) {
    const m = Number(us[1]);
    const d = Number(us[2]);
    const y = Number(us[3]);
    if (m < 1 || m > 12 || d < 1 || d > 31) return null;
    return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  }

  return null;
}

export function computeImportHash(input: {
  date: string;
  amountCents: number;
  description: string;
  accountId: number;
}): string {
  const payload = [
    input.date,
    String(input.amountCents),
    input.description.trim().toLowerCase(),
    String(input.accountId),
  ].join("|");
  return createHash("sha256").update(payload).digest("hex");
}

export type CategoryRule = {
  pattern: string;
  categoryId: number;
};

/** Match description against pipe-separated keyword rules (case-insensitive). */
export function matchCategoryRule(
  description: string,
  rules: CategoryRule[],
): number | null {
  const hay = description.toUpperCase();
  for (const rule of rules) {
    const parts = rule.pattern
      .split("|")
      .map((p) => p.trim().toUpperCase())
      .filter(Boolean);
    for (const part of parts) {
      if (hay.includes(part)) return rule.categoryId;
    }
  }
  return null;
}

export const DEFAULT_CATEGORY_RULE_PATTERNS: Array<{
  pattern: string;
  categoryName: string;
}> = [
  { pattern: "COSTCO|WALMART|GIANT|TRADER JOE|WHOLE FOODS", categoryName: "Groceries" },
  { pattern: "SHELL|EXXON|BP|CHEVRON|WAWA", categoryName: "Gas" },
  { pattern: "NETFLIX|SPOTIFY|APPLE.COM|YOUTUBE", categoryName: "Subscriptions" },
  // Eating out before Transport so "UBER EATS" does not match UBER rides.
  { pattern: "UBER EATS|DOORDASH|GRUBHUB", categoryName: "Eating out" },
  { pattern: "UBER|LYFT", categoryName: "Transport" },
];
