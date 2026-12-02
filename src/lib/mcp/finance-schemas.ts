import { z } from "zod";

import { moneyAmountCentsSchema, moneyCurrencySchema } from "@/lib/validators";

import { ymdDateSchema } from "./schemas";

const optionalYmd = z
  .union([z.literal(""), ymdDateSchema])
  .optional()
  .transform((value) => (value === "" || value == null ? undefined : value));

const monthKeySchema = z
  .string()
  .regex(/^\d{4}-\d{2}$/, "Month must be YYYY-MM")
  .optional();

export const finMonthSummarySchema = z.object({
  month: monthKeySchema,
});

export const finListTransactionsSchema = z.object({
  from: optionalYmd,
  to: optionalYmd,
  categoryName: z.string().trim().min(1).optional(),
  kind: z.enum(["income", "expense", "all"]).default("all"),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export const finAddTransactionSchema = z.object({
  date: optionalYmd,
  kind: z.enum(["income", "expense"]),
  amount: moneyAmountCentsSchema,
  currency: moneyCurrencySchema.default("USD"),
  categoryName: z.string().trim().min(1, "categoryName is required"),
  accountName: z.string().trim().min(1).optional(),
  note: z
    .union([z.literal(""), z.string().trim().max(500)])
    .optional()
    .transform((value) => (value === "" || value == null ? null : value)),
});

export const finListRecurringSchema = z.object({
  activeOnly: z.coerce.boolean().default(true),
});

export const finListLoansSchema = z.object({});

export const finAddLoanPaymentSchema = z.object({
  loanName: z.string().trim().min(1, "loanName is required"),
  amount: moneyAmountCentsSchema,
  date: optionalYmd,
  note: z
    .union([z.literal(""), z.string().trim().max(500)])
    .optional()
    .transform((value) => (value === "" || value == null ? null : value)),
});

export const finListGoalsSchema = z.object({});

export const finSetBudgetSchema = z.object({
  categoryName: z.string().trim().min(1, "categoryName is required"),
  monthlyBudget: moneyAmountCentsSchema,
});

export type FinMonthSummaryInput = z.infer<typeof finMonthSummarySchema>;
export type FinListTransactionsInput = z.infer<typeof finListTransactionsSchema>;
export type FinAddTransactionInput = z.infer<typeof finAddTransactionSchema>;
export type FinListRecurringInput = z.infer<typeof finListRecurringSchema>;
export type FinAddLoanPaymentInput = z.infer<typeof finAddLoanPaymentSchema>;
export type FinSetBudgetInput = z.infer<typeof finSetBudgetSchema>;
