import { describe, expect, it } from "vitest";

import {
  computeImportHash,
  dropAccountNumberColumns,
  isAccountNumberHeader,
  mapDebitCreditAmount,
  matchCategoryRule,
  normalizeCsvDate,
  parseCsvAmountCell,
} from "./csv-import";

describe("account number column detection", () => {
  it("flags account-number headers", () => {
    expect(isAccountNumberHeader("Account Number")).toBe(true);
    expect(isAccountNumberHeader("Routing Number")).toBe(true);
    expect(isAccountNumberHeader("Description")).toBe(false);
  });

  it("drops account-number columns from parsed tables", () => {
    const result = dropAccountNumberColumns(
      ["Date", "Account Number", "Description", "Amount"],
      [
        ["2026-01-01", "123456789012", "COSTCO", "-25.00"],
        ["2026-01-02", "123456789012", "SHELL", "-40.00"],
      ],
    );
    expect(result.headers).toEqual(["Date", "Description", "Amount"]);
    expect(result.rows[0]).toEqual(["2026-01-01", "COSTCO", "-25.00"]);
  });
});

describe("mapDebitCreditAmount", () => {
  it("treats negative amount as expense", () => {
    expect(
      mapDebitCreditAmount({
        amountRaw: "-25.50",
        debitRaw: null,
        creditRaw: null,
        invert: false,
      }),
    ).toEqual({ amountCents: 2550, kind: "expense" });
  });

  it("treats positive amount as income", () => {
    expect(
      mapDebitCreditAmount({
        amountRaw: "100",
        debitRaw: null,
        creditRaw: null,
        invert: false,
      }),
    ).toEqual({ amountCents: 10000, kind: "income" });
  });

  it("uses debit/credit columns and invert toggle", () => {
    expect(
      mapDebitCreditAmount({
        amountRaw: null,
        debitRaw: "20",
        creditRaw: null,
        invert: false,
      }),
    ).toEqual({ amountCents: 2000, kind: "expense" });

    expect(
      mapDebitCreditAmount({
        amountRaw: null,
        debitRaw: "20",
        creditRaw: null,
        invert: true,
      }),
    ).toEqual({ amountCents: 2000, kind: "income" });

    expect(
      mapDebitCreditAmount({
        amountRaw: null,
        debitRaw: null,
        creditRaw: "50",
        invert: false,
      }),
    ).toEqual({ amountCents: 5000, kind: "income" });
  });
});

describe("computeImportHash", () => {
  it("is stable and changes when inputs change", () => {
    const a = computeImportHash({
      date: "2026-01-01",
      amountCents: 2500,
      description: "Costco",
      accountId: 1,
    });
    const b = computeImportHash({
      date: "2026-01-01",
      amountCents: 2500,
      description: "costco",
      accountId: 1,
    });
    const c = computeImportHash({
      date: "2026-01-01",
      amountCents: 2501,
      description: "Costco",
      accountId: 1,
    });
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).toHaveLength(64);
  });
});

describe("normalizeCsvDate + parseCsvAmountCell + rules", () => {
  it("normalizes dates", () => {
    expect(normalizeCsvDate("2026-03-01")).toBe("2026-03-01");
    expect(normalizeCsvDate("3/1/2026")).toBe("2026-03-01");
  });

  it("parses parenthetical negatives", () => {
    expect(parseCsvAmountCell("(12.34)")).toBe(-1234);
  });

  it("matches keyword rules", () => {
    expect(
      matchCategoryRule("COSTCO WHOLESALE", [
        { pattern: "COSTCO|WALMART", categoryId: 9 },
      ]),
    ).toBe(9);
    expect(
      matchCategoryRule("RANDOM STORE", [
        { pattern: "COSTCO|WALMART", categoryId: 9 },
      ]),
    ).toBeNull();
  });

  it("matches Uber Eats before Transport Uber rides", () => {
    const rules = [
      { pattern: "UBER EATS|DOORDASH|GRUBHUB", categoryId: 1 },
      { pattern: "UBER|LYFT", categoryId: 2 },
    ];
    expect(matchCategoryRule("UBER EATS DOWNTOWN", rules)).toBe(1);
    expect(matchCategoryRule("UBER TRIP", rules)).toBe(2);
    expect(matchCategoryRule("LYFT RIDE", rules)).toBe(2);
  });
});
