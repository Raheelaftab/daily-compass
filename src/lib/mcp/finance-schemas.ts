import { z } from "zod";

import { parseDollarsToCentsAllowZero } from "@/lib/money/amount";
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
  /** Opening balance entry: sets a starting balance, not income/spending. */
  isOpeningBalance: z.boolean().optional(),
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
    if (value === undefined) return undefined;
    if (value === "" || value === null) return null;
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

/** Like optionalMoneyCents, but 0 is valid ("nothing planned"). */
const optionalPlannedPaymentCents = z
  .union([z.string(), z.number(), z.null()])
  .optional()
  .transform((value, ctx) => {
    if (value === undefined) return undefined;
    if (value === "" || value === null) return null;
    const cents = parseDollarsToCentsAllowZero(value);
    if (cents == null) {
      ctx.addIssue({
        code: "custom",
        message: "plannedPayment must be 0 or a valid amount",
      });
      return z.NEVER;
    }
    return cents;
  });

/** Next payment due date: omitted = unchanged, "" / null = clear. */
const optionalNextPaymentDueDate = z
  .union([z.literal(""), ymdDateSchema, z.null()])
  .optional()
  .transform((value) =>
    value === undefined ? undefined : value === "" || value === null ? null : value,
  );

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

const optionalDayOfMonth = z
  .union([z.string(), z.number(), z.null()])
  .optional()
  .transform((value, ctx) => {
    if (value === undefined) return undefined;
    if (value === "" || value === null) return null;
    const n = typeof value === "number" ? value : Number(value);
    if (!Number.isInteger(n) || n < 1 || n > 31) {
      ctx.addIssue({ code: "custom", message: "Day must be 1–31" });
      return z.NEVER;
    }
    return n;
  });

const optionalAprPct = z
  .union([z.string(), z.number(), z.null()])
  .optional()
  .transform((value, ctx) => {
    if (value === undefined) return undefined;
    if (value === "" || value === null) return null;
    const n = typeof value === "number" ? value : Number(value);
    if (!Number.isFinite(n) || n < 0 || n > 100) {
      ctx.addIssue({ code: "custom", message: "Invalid APR" });
      return z.NEVER;
    }
    return n;
  });

const optionalLast4 = z
  .union([
    z.literal(""),
    z.string().regex(/^\d{4}$/, "last4 must be exactly 4 digits"),
    z.null(),
  ])
  .optional()
  .transform((value) =>
    value === undefined ? undefined : value === "" || value === null ? null : value,
  );

/**
 * Amount already owed on a card (dollars, ≥ 0). Stored as a negative
 * openingBalanceCents so it counts toward balance owed but never as spending.
 */
const optionalOwedCents = z
  .union([z.string(), z.number(), z.null()])
  .optional()
  .transform((value, ctx) => {
    if (value === undefined) return undefined;
    if (value === "" || value === null) return null;
    if (Number(value) === 0) return 0;
    const parsed = moneyAmountCentsSchema.safeParse(value);
    if (!parsed.success) {
      ctx.addIssue({ code: "custom", message: "Invalid opening balance" });
      return z.NEVER;
    }
    return parsed.data;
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
  dueDay: optionalDayOfMonth,
  interestRatePct: optionalAprPct,
});

export const finMonthPlanSchema = z.object({
  month: monthKeySchema,
});

export const finMarkBillPaidSchema = z
  .object({
    id: z.coerce.number().int().positive().optional(),
    name: z.string().trim().min(1).max(120).optional(),
    date: optionalYmd,
    accountName: z.string().trim().min(1).max(120).optional(),
  })
  .refine(
    (data) => data.id != null || (data.name != null && data.name.length > 0),
    { message: "id or name is required" },
  );

export const finListCardsSchema = z.object({});

export const finAddCardSchema = z.object({
  name: z.string().trim().min(1, "name is required").max(120),
  creditLimit: optionalMoneyCents,
  statementDay: optionalDayOfMonth,
  dueDay: optionalDayOfMonth,
  aprPct: optionalAprPct,
  minPayment: optionalMoneyCents,
  plannedPayment: optionalPlannedPaymentCents,
  nextPaymentDueDate: optionalNextPaymentDueDate,
  last4: optionalLast4,
  openingBalance: optionalOwedCents,
  currency: moneyCurrencySchema.default("USD"),
});

export const finUpdateCardSchema = z.object({
  name: z.string().trim().min(1, "name is required").max(120),
  newName: z.string().trim().min(1).max(120).optional(),
  creditLimit: optionalMoneyCents,
  statementDay: optionalDayOfMonth,
  dueDay: optionalDayOfMonth,
  aprPct: optionalAprPct,
  minPayment: optionalMoneyCents,
  plannedPayment: optionalPlannedPaymentCents,
  nextPaymentDueDate: optionalNextPaymentDueDate,
  last4: optionalLast4,
  openingBalance: optionalOwedCents,
});

export const finAddCardInstallmentSchema = z.object({
  cardName: z.string().trim().min(1, "cardName is required").max(120),
  name: z.string().trim().min(1, "name is required").max(120),
  monthlyAmount: moneyAmountCentsSchema,
  monthsLeft: z.coerce.number().int().min(1).max(600),
  startDate: optionalYmd,
});

/** Patch a loan by name. Omitted fields are left unchanged; null clears. */
export const finUpdateLoanSchema = z.object({
  name: z.string().trim().min(1, "name is required").max(120),
  newName: z.string().trim().min(1).max(120).optional(),
  lender: z
    .union([z.literal(""), z.string().trim().max(200), z.null()])
    .optional()
    .transform((value) =>
      value === undefined ? undefined : value === "" || value === null ? null : value,
    ),
  plannedMonthlyPayment: optionalMoneyCents,
  dueDay: optionalDayOfMonth,
  interestRatePct: optionalAprPct,
  notes: z
    .union([z.literal(""), z.string().trim().max(500), z.null()])
    .optional()
    .transform((value) =>
      value === undefined ? undefined : value === "" || value === null ? null : value,
    ),
  active: z.boolean().optional(),
});

/** Patch a recurring item by id (preferred) or exact name. */
export const finUpdateRecurringSchema = z.object({
  id: z.coerce.number().int().positive().optional(),
  name: z.string().trim().min(1).max(120).optional(),
  newName: z.string().trim().min(1).max(120).optional(),
  amount: moneyAmountCentsSchema.optional(),
  cycle: z.enum(["weekly", "monthly", "quarterly", "yearly"]).optional(),
  nextDate: ymdDateSchema.optional(),
  categoryName: z.string().trim().min(1).optional(),
  active: z.boolean().optional(),
});

export const finSaveMonthPlanSchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/, "Month must be YYYY-MM"),
  content: z
    .string()
    .trim()
    .min(1, "content is required")
    .max(20000, "content must be ≤ 20,000 characters"),
});

export const finGetSavedMonthPlanSchema = z.object({
  month: monthKeySchema,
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
export type FinAddCardInput = z.infer<typeof finAddCardSchema>;
export type FinUpdateCardInput = z.infer<typeof finUpdateCardSchema>;
export type FinAddCardInstallmentInput = z.infer<
  typeof finAddCardInstallmentSchema
>;
export type FinMonthPlanInput = z.infer<typeof finMonthPlanSchema>;
export type FinMarkBillPaidInput = z.infer<typeof finMarkBillPaidSchema>;
export type FinUpdateLoanInput = z.infer<typeof finUpdateLoanSchema>;
export type FinUpdateRecurringInput = z.infer<typeof finUpdateRecurringSchema>;
export type FinSaveMonthPlanInput = z.infer<typeof finSaveMonthPlanSchema>;
export type FinGetSavedMonthPlanInput = z.infer<
  typeof finGetSavedMonthPlanSchema
>;
