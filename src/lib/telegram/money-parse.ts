import { parseDollarsToCents } from "@/lib/money/amount";
import {
  isMoneyCurrency,
  type MoneyCurrency,
} from "@/lib/money/types";

export type ParsedMoneyAmount = {
  amountCents: number;
  currency: MoneyCurrency;
};

/**
 * Parse Telegram money amounts:
 * `25`, `25.50`, `$25`, `25aed`, `5000pkr`, `$25.5 AED`
 */
export function parseMoneyAmountToken(raw: string): ParsedMoneyAmount | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const match = trimmed.match(
    /^\$?\s*(\d+(?:\.\d{1,2})?)\s*([a-zA-Z]{3})?$/i,
  );
  if (!match) return null;

  const amountPart = match[1]!;
  const suffix = match[2]?.toUpperCase();
  const currency: MoneyCurrency =
    suffix && isMoneyCurrency(suffix) ? suffix : "USD";
  if (suffix && !isMoneyCurrency(suffix)) return null;

  const cents = parseDollarsToCents(amountPart);
  if (cents == null) return null;
  return { amountCents: cents, currency };
}

/**
 * Split `/spent` / `/earned` args into amount token + remaining words.
 * Amount is the first whitespace-separated token.
 */
export function splitMoneyCommandArgs(args: string): {
  amountToken: string;
  rest: string;
} | null {
  const trimmed = args.trim();
  if (!trimmed) return null;
  const space = trimmed.search(/\s/);
  if (space < 0) {
    return { amountToken: trimmed, rest: "" };
  }
  return {
    amountToken: trimmed.slice(0, space),
    rest: trimmed.slice(space + 1).trim(),
  };
}

export type CategoryCandidate = {
  id: number;
  name: string;
};

/**
 * Fuzzy-match category by name: exact → prefix → contains (case-insensitive).
 * Returns a single best match, or null if none / ambiguous (multiple equal-strength).
 */
export function fuzzyMatchCategory(
  queryWords: string[],
  categories: CategoryCandidate[],
): CategoryCandidate | null {
  const query = queryWords.join(" ").trim().toLowerCase();
  if (!query || categories.length === 0) return null;

  const exact = categories.filter((c) => c.name.toLowerCase() === query);
  if (exact.length === 1) return exact[0]!;
  if (exact.length > 1) return null;

  const prefix = categories.filter((c) =>
    c.name.toLowerCase().startsWith(query),
  );
  if (prefix.length === 1) return prefix[0]!;
  if (prefix.length > 1) return null;

  // Try first word as prefix/contains when multi-word (e.g. "groceries costco")
  const first = queryWords[0]?.toLowerCase() ?? "";
  if (first && queryWords.length > 1) {
    const firstExact = categories.filter(
      (c) => c.name.toLowerCase() === first,
    );
    if (firstExact.length === 1) return firstExact[0]!;

    const firstPrefix = categories.filter((c) =>
      c.name.toLowerCase().startsWith(first),
    );
    if (firstPrefix.length === 1) return firstPrefix[0]!;

    const firstContains = categories.filter((c) =>
      c.name.toLowerCase().includes(first),
    );
    if (firstContains.length === 1) return firstContains[0]!;
  }

  const contains = categories.filter((c) =>
    c.name.toLowerCase().includes(query),
  );
  if (contains.length === 1) return contains[0]!;

  return null;
}

/** Words after the amount: category query + optional note. */
export function splitCategoryAndNote(
  rest: string,
  matchedCategoryName: string | null,
): { categoryWords: string[]; note: string | null } {
  const words = rest.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return { categoryWords: [], note: null };
  }

  if (!matchedCategoryName) {
    // Prefer first word as category hint; rest is note candidate for buttons flow
    return {
      categoryWords: words,
      note: words.length > 1 ? words.slice(1).join(" ") : null,
    };
  }

  const nameWords = matchedCategoryName.toLowerCase().split(/\s+/);
  let consumed = 0;
  for (let i = 0; i < nameWords.length && i < words.length; i++) {
    if (words[i]!.toLowerCase() === nameWords[i]) consumed += 1;
    else break;
  }
  if (consumed === 0) {
    // Matched via first-word / contains — consume first word only
    consumed = 1;
  }
  const noteWords = words.slice(consumed);
  return {
    categoryWords: words.slice(0, consumed),
    note: noteWords.length > 0 ? noteWords.join(" ") : null,
  };
}
