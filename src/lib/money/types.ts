export const MONEY_CURRENCIES = ["USD", "AED", "PKR"] as const;
export type MoneyCurrency = (typeof MONEY_CURRENCIES)[number];

export const FIN_ACCOUNT_TYPES = [
  "cash",
  "checking",
  "savings",
  "credit_card",
  "other",
] as const;
export type FinAccountType = (typeof FIN_ACCOUNT_TYPES)[number];

export const FIN_TX_KINDS = [
  "income",
  "expense",
  "transfer",
  "loan_payment",
  "goal_contribution",
] as const;
export type FinTxKind = (typeof FIN_TX_KINDS)[number];

export function isMoneyCurrency(value: string): value is MoneyCurrency {
  return (MONEY_CURRENCIES as readonly string[]).includes(value);
}
