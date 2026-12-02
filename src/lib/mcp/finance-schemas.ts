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

export const finListCategoriesSchema = z.object({
  kind: z.enum(["income", "expense", "all"]).default("all"),
  includeArchived: z.coerce.boolean().default(false),
});

const optionalMoneyCents = z
  .union([z.string(), z.number(), z.null()])
  .optional()
  .transform((value, ctx) => {
    if (value === "" || value == null) return null;
    const parsed = moneyAmountCentsSchema.safeParse(value);
    if (!parsed.success) {
      ctx.addIssue({
        code: "custom",
        message: parsed.error.issues[0]?.message ?? "Invalid amount",
      });
      return z.NEVER;
    }
    return parsed.data;
  });

export const finAddCategorySchema = z.object({
  name: z.string().trim().min(1, "name is required").max(120),
  kind: z.enum(["income", "expense"]),
  costType: z.enum(["fixed", "variable"]).optional().nullable(),
  monthlyBudget: optionalMoneyCents,
});

export const finAddRecurringSchema = z.object({
  name: z.string().trim().min(1, "name is required").max(120),
  type: z.enum(["subscription", "bill", "income"]),
  amount: moneyAmountCentsSchema,
  currency: moneyCurrencySchema.default("USD"),
  cycle: z.enum(["weekly", "monthly", "quarterly", "yearly"]),
  nextDate: ymdDateSchema,
  categoryName: z.string().trim().min(1).optional(),
});

export const finAddLoanSchema = z.object({
  name: z.string().trim().min(1, "name is required").max(120),
  lender: z
    .union([z.literal(""), z.string().trim().max(200)])
    .optional()
    .transform((value) => (value === "" || value == null ? null : value)),
  principal: moneyAmountCentsSchema,
  currency: moneyCurrencySchema.default("USD"),
  startDate: optionalYmd,
  plannedMonthlyPayment: optionalMoneyCents,
});

export type FinMonthSummaryInput = z.infer<typeof finMonthSummarySchema>;
export type FinListTransactionsInput = z.infer<typeof finListTransactionsSchema>;
export type FinAddTransactionInput = z.infer<typeof finAddTransactionSchema>;
export type FinListRecurringInput = z.infer<typeof finListRecurringSchema>;
export type FinAddLoanPaymentInput = z.infer<typeof finAddLoanPaymentSchema>;
export type FinSetBudgetInput = z.infer<typeof finSetBudgetSchema>;
export type FinListCategoriesInput = z.infer<typeof finListCategoriesSchema>;
export type FinAddCategoryInput = z.infer<typeof finAddCategorySchema>;
export type FinAddRecurringInput = z.infer<typeof finAddRecurringSchema>;
export type FinAddLoanInput = z.infer<typeof finAddLoanSchema>;
