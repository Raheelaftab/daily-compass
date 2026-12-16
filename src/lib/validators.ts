import { z } from "zod";

import {
  parseDollarsToCents,
  parseDollarsToCentsAllowZero,
} from "@/lib/money/amount";
import { MONEY_CURRENCIES } from "@/lib/money/types";
import { isValidRecurrenceString, serializeRecurrence, parseRecurrence } from "@/lib/recurrence";

export const loginSchema = z.object({
  email: z.email(),
  password: z.string().min(1),
});

export type LoginInput = z.infer<typeof loginSchema>;

export const taskPrioritySchema = z.enum(["high", "medium", "low"]);
export const taskStatusSchema = z.enum(["todo", "in_progress", "done"]);

const optionalDate = z
  .union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date")])
  .optional()
  .transform((value) => (value === "" || value == null ? undefined : value));

const optionalNotes = z
  .union([z.literal(""), z.string().trim().max(5000)])
  .optional()
  .transform((value) => (value === "" || value == null ? undefined : value));

/** null / "" / "none" clear recurrence; otherwise stored recurrence string. */
export const recurrenceFieldSchema = z
  .union([z.null(), z.string()])
  .optional()
  .transform((value, ctx) => {
    if (value === undefined) return undefined;
    if (value == null || value === "" || value === "none") return null;
    if (!isValidRecurrenceString(value)) {
      ctx.addIssue({
        code: "custom",
        message: "Invalid recurrence",
      });
      return z.NEVER;
    }
    return serializeRecurrence(parseRecurrence(value));
  });

export const createTaskSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(200),
  areaId: z.coerce.number().int().positive(),
  priority: taskPrioritySchema.default("medium"),
  dueDate: optionalDate,
  notes: optionalNotes,
  recurrence: recurrenceFieldSchema,
});

export const updateTaskSchema = createTaskSchema.extend({
  id: z.coerce.number().int().positive(),
});

export const setTaskStatusSchema = z.object({
  id: z.coerce.number().int().positive(),
  status: taskStatusSchema,
});

export const taskIdSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export type CreateTaskInput = z.infer<typeof createTaskSchema>;
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;

const optionalTaskId = z
  .union([z.literal(""), z.coerce.number().int().positive()])
  .optional()
  .transform((value) =>
    value === "" || value == null ? undefined : value,
  );

const optionalLogNote = z
  .union([z.literal(""), z.string().trim().max(300)])
  .optional()
  .transform((value) => (value === "" || value == null ? undefined : value));

export const logTimeSchema = z.object({
  areaId: z.coerce.number().int().positive(),
  minutes: z.coerce.number().int().min(1).max(720),
  note: optionalLogNote,
  taskId: optionalTaskId,
  logDate: optionalDate,
});

export const deleteTimeLogSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export type LogTimeInput = z.infer<typeof logTimeSchema>;

export const createHabitSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
});

export const updateHabitSchema = z.object({
  id: z.coerce.number().int().positive(),
  name: z.string().trim().min(1).max(100).optional(),
  isActive: z.boolean().optional(),
});

export const toggleHabitSchema = z.object({
  habitId: z.coerce.number().int().positive(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date"),
});

export type CreateHabitInput = z.infer<typeof createHabitSchema>;
export type UpdateHabitInput = z.infer<typeof updateHabitSchema>;

export const saveWeeklyReviewSchema = z.object({
  weekStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid week"),
  wins: z.string().max(10000).optional().default(""),
  slipped: z.string().max(10000).optional().default(""),
  nextTop3: z.string().max(10000).optional().default(""),
});

export const updateAreaSchema = z.object({
  id: z.coerce.number().int().positive(),
  name: z.string().trim().min(1, "Name is required").max(60),
  color: z.enum([
    "purple",
    "blue",
    "teal",
    "orange",
    "red",
    "green",
    "yellow",
    "gray",
  ]),
  /** Hours as decimal string/number; empty string → log-only (null minutes). */
  weeklyTargetHours: z.union([
    z.literal(""),
    z.coerce.number().min(0).max(168),
  ]),
  isActive: z.boolean(),
  sortOrder: z.coerce.number().int().min(0).max(999),
});

export const updateTelegramDigestsSchema = z
  .object({
    morningDigest: z.boolean().optional(),
    eveningNudge: z.boolean().optional(),
  })
  .refine(
    (data) =>
      data.morningDigest !== undefined || data.eveningNudge !== undefined,
    { message: "Provide at least one toggle" },
  );

export const updatePrayerSettingsSchema = z.object({
  city: z.string().trim().min(1).max(100),
  state: z.string().trim().min(1).max(50),
  country: z.string().trim().min(1).max(50),
  latitude: z
    .string()
    .trim()
    .min(1, "Latitude is required")
    .max(20),
  longitude: z
    .string()
    .trim()
    .min(1, "Longitude is required")
    .max(20),
  method: z.coerce.number().int().min(0).max(99),
  school: z.coerce.number().int().min(0).max(1),
  snoozeOptionAMinutes: z.coerce.number().int().min(1).max(180),
  snoozeOptionBMinutes: z.coerce.number().int().min(1).max(180),
  reRemindIntervalMinutes: z.coerce.number().int().min(1).max(180),
  fajrEnabled: z.boolean(),
  dhuhrEnabled: z.boolean(),
  asrEnabled: z.boolean(),
  maghribEnabled: z.boolean(),
  ishaEnabled: z.boolean(),
});

export type SaveWeeklyReviewInput = z.infer<typeof saveWeeklyReviewSchema>;
export type UpdateAreaInput = z.infer<typeof updateAreaSchema>;
export type UpdateTelegramDigestsInput = z.infer<
  typeof updateTelegramDigestsSchema
>;
export type UpdatePrayerSettingsInput = z.infer<
  typeof updatePrayerSettingsSchema
>;

const optionalNote = z
  .union([z.literal(""), z.string().trim().max(500), z.null()])
  .optional()
  .transform((value) => (value === "" || value == null ? null : value));

/** Positive amount in cents from a dollar string/number. */
export const moneyAmountCentsSchema = z
  .union([z.string(), z.number()])
  .transform((value, ctx) => {
    const cents = parseDollarsToCents(value);
    if (cents == null) {
      ctx.addIssue({
        code: "custom",
        message: "Enter a valid amount greater than 0",
      });
      return z.NEVER;
    }
    return cents;
  });

export const finTxKindSchema = z.enum(["income", "expense"]);
export const moneyCurrencySchema = z.enum(MONEY_CURRENCIES);

export const createFinTransactionSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date"),
  kind: finTxKindSchema,
  amount: moneyAmountCentsSchema,
  currency: moneyCurrencySchema.default("USD"),
  accountId: z.coerce.number().int().positive(),
  categoryId: z.coerce.number().int().positive(),
  note: optionalNote,
  /** Opening-balance entry: sets a starting balance, not income/spending. */
  isOpeningBalance: z.boolean().optional(),
});

export const updateFinTransactionSchema = createFinTransactionSchema.extend({
  id: z.coerce.number().int().positive(),
});

export const deleteFinTransactionSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export type CreateFinTransactionInput = z.infer<
  typeof createFinTransactionSchema
>;
export type UpdateFinTransactionInput = z.infer<
  typeof updateFinTransactionSchema
>;

export const finRecurringTypeSchema = z.enum([
  "subscription",
  "bill",
  "income",
]);
export const finRecurringCycleSchema = z.enum([
  "weekly",
  "monthly",
  "quarterly",
  "yearly",
]);

export const createFinRecurringSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(120),
  type: finRecurringTypeSchema,
  amount: moneyAmountCentsSchema,
  currency: moneyCurrencySchema.default("USD"),
  cycle: finRecurringCycleSchema,
  nextDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date"),
  categoryId: z.coerce.number().int().positive().optional().nullable(),
  accountId: z.coerce.number().int().positive().optional().nullable(),
  remindDaysBefore: z.coerce.number().int().min(0).max(30).default(3),
  autoLog: z.coerce.boolean().default(false),
  notes: optionalNote,
});

export const updateFinRecurringSchema = createFinRecurringSchema.extend({
  id: z.coerce.number().int().positive(),
  active: z.coerce.boolean().optional(),
});

export const finRecurringIdSchema = z.object({
  id: z.coerce.number().int().positive(),
});

const ymdSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date");

/** Mark paid from the plan. dueDate is the occurrence row; date overrides the ledger date. */
export const finRecurringPaidSchema = z.object({
  id: z.coerce.number().int().positive(),
  date: ymdSchema.optional(),
  dueDate: ymdSchema.optional(),
});

export const undoFinRecurringPaidSchema = z.object({
  id: z.coerce.number().int().positive(),
  transactionId: z.coerce.number().int().positive(),
  dueDate: ymdSchema,
});

const optionalNullableYmd = z
  .union([
    z.literal(""),
    z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date"),
    z.null(),
  ])
  .optional()
  .transform((value) => (value === "" || value == null ? null : value));

const optionalInterestRatePct = z
  .union([z.string(), z.number(), z.null()])
  .optional()
  .transform((value, ctx) => {
    if (value === "" || value == null) return null;
    const n = typeof value === "number" ? value : Number(value);
    if (!Number.isFinite(n) || n < 0 || n > 100) {
      ctx.addIssue({ code: "custom", message: "Invalid interest rate" });
      return z.NEVER;
    }
    return n;
  });

const optionalPlannedMonthlyPayment = z
  .union([z.string(), z.number(), z.null()])
  .optional()
  .transform((value, ctx) => {
    if (value === "" || value == null) return null;
    const cents = parseDollarsToCents(value);
    if (cents == null) {
      ctx.addIssue({
        code: "custom",
        message: "Enter a valid monthly payment",
      });
      return z.NEVER;
    }
    return cents;
  });

const optionalLoanDueDay = z
  .union([z.string(), z.number(), z.null()])
  .optional()
  .transform((value, ctx) => {
    if (value === "" || value == null) return null;
    const n = typeof value === "number" ? value : Number(value);
    if (!Number.isInteger(n) || n < 1 || n > 31) {
      ctx.addIssue({ code: "custom", message: "Due day must be 1–31" });
      return z.NEVER;
    }
    return n;
  });

export const createFinLoanSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(120),
  lender: optionalNote,
  direction: z.enum(["i_owe", "owed_to_me"]).default("i_owe"),
  principal: moneyAmountCentsSchema,
  currency: moneyCurrencySchema.default("USD"),
  startDate: optionalNullableYmd,
  interestRatePct: optionalInterestRatePct,
  plannedMonthlyPayment: optionalPlannedMonthlyPayment,
  dueDay: optionalLoanDueDay,
  notes: optionalNote,
});

export const updateFinLoanSchema = createFinLoanSchema.extend({
  id: z.coerce.number().int().positive(),
  active: z.coerce.boolean().optional(),
});

export const finLoanIdSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export const createFinLoanPaymentSchema = z.object({
  loanId: z.coerce.number().int().positive(),
  amount: moneyAmountCentsSchema,
  currency: moneyCurrencySchema.default("USD"),
  accountId: z.coerce.number().int().positive(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date"),
  note: optionalNote,
});

export const createFinGoalSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(120),
  target: moneyAmountCentsSchema,
  currency: moneyCurrencySchema.default("USD"),
  targetDate: optionalNullableYmd,
});

export const updateFinGoalSchema = createFinGoalSchema.extend({
  id: z.coerce.number().int().positive(),
  active: z.coerce.boolean().optional(),
});

export const finGoalIdSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export const createFinGoalContributionSchema = z.object({
  goalId: z.coerce.number().int().positive(),
  amount: moneyAmountCentsSchema,
  currency: moneyCurrencySchema.default("USD"),
  accountId: z.coerce.number().int().positive(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date"),
  note: optionalNote,
});

export const importFinTransactionsSchema = z.object({
  accountId: z.coerce.number().int().positive(),
  currency: moneyCurrencySchema.default("USD"),
  rows: z
    .array(
      z.object({
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date"),
        kind: z.enum(["income", "expense"]),
        amountCents: z.number().int().positive(),
        categoryId: z.number().int().positive().nullable(),
        note: z.string().trim().max(500).nullable(),
        importHash: z.string().length(64),
        skip: z.boolean().optional(),
      }),
    )
    .min(1)
    .max(5000),
});

/** Empty/null clears budget; otherwise positive dollar amount → cents. */
export const optionalMonthlyBudgetCentsSchema = z
  .union([z.string(), z.number(), z.null()])
  .optional()
  .transform((value, ctx) => {
    if (value === "" || value == null) return null;
    const cents = parseDollarsToCents(value);
    if (cents == null) {
      ctx.addIssue({
        code: "custom",
        message: "Enter a valid budget amount greater than 0",
      });
      return z.NEVER;
    }
    return cents;
  });

/**
 * Empty/null clears the value; 0 is valid (means "nothing planned"); otherwise
 * a positive dollar amount → cents.
 */
export const optionalPlannedPaymentCentsSchema = z
  .union([z.string(), z.number(), z.null()])
  .optional()
  .transform((value, ctx) => {
    if (value === "" || value == null) return null;
    const cents = parseDollarsToCentsAllowZero(value);
    if (cents == null) {
      ctx.addIssue({
        code: "custom",
        message: "Enter a valid amount (0 or more)",
      });
      return z.NEVER;
    }
    return cents;
  });

export const createFinCategorySchema = z
  .object({
    name: z.string().trim().min(1, "Name is required").max(120),
    kind: finTxKindSchema,
    costType: z.enum(["fixed", "variable"]).optional().nullable(),
    monthlyBudget: optionalMonthlyBudgetCentsSchema,
  })
  .superRefine((data, ctx) => {
    if (data.kind === "income" && data.costType != null) {
      ctx.addIssue({
        code: "custom",
        message: "Income categories cannot have fixed/variable",
        path: ["costType"],
      });
    }
    if (data.kind === "expense" && data.costType == null) {
      ctx.addIssue({
        code: "custom",
        message: "Expense categories need fixed or variable",
        path: ["costType"],
      });
    }
  });

export const updateFinCategorySchema = createFinCategorySchema.and(
  z.object({
    id: z.coerce.number().int().positive(),
    archived: z.coerce.boolean().optional(),
  }),
);

export const finCategoryIdSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export const createFinCategoryRuleSchema = z.object({
  pattern: z
    .string()
    .trim()
    .min(1, "Pattern is required")
    .max(500),
  categoryId: z.coerce.number().int().positive(),
});

export const updateFinCategoryRuleSchema = createFinCategoryRuleSchema.extend({
  id: z.coerce.number().int().positive(),
});

export const deleteFinCategoryRuleSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export type CreateFinCategoryInput = z.infer<typeof createFinCategorySchema>;
export type UpdateFinCategoryInput = z.infer<typeof updateFinCategorySchema>;
export type CreateFinCategoryRuleInput = z.infer<
  typeof createFinCategoryRuleSchema
>;
export type UpdateFinCategoryRuleInput = z.infer<
  typeof updateFinCategoryRuleSchema
>;

export const payCreditCardSchema = z.object({
  cardAccountId: z.coerce.number().int().positive(),
  fromAccountId: z.coerce.number().int().positive(),
  amount: moneyAmountCentsSchema,
  currency: moneyCurrencySchema.default("USD"),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date"),
  note: optionalNote,
});

export type PayCreditCardInput = z.infer<typeof payCreditCardSchema>;

const optionalDayOfMonth = z
  .union([z.string(), z.number(), z.null()])
  .optional()
  .transform((value, ctx) => {
    if (value === "" || value == null) return null;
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
    if (value === "" || value == null) return null;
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
    z.string().regex(/^\d{4}$/, "Enter exactly 4 digits"),
    z.null(),
  ])
  .optional()
  .transform((value) => (value === "" || value == null ? null : value));

export const createFinCardSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(120),
  creditLimit: optionalMonthlyBudgetCentsSchema,
  statementDay: optionalDayOfMonth,
  dueDay: optionalDayOfMonth,
  aprPct: optionalAprPct,
  minPayment: optionalMonthlyBudgetCentsSchema,
  plannedPayment: optionalPlannedPaymentCentsSchema,
  nextPaymentDueDate: optionalNullableYmd,
  last4: optionalLast4,
  currency: moneyCurrencySchema.default("USD"),
});

export const updateFinCardSchema = createFinCardSchema.and(
  z.object({
    id: z.coerce.number().int().positive(),
  }),
);

export const finCardIdSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export const createFinCardInstallmentSchema = z.object({
  cardId: z.coerce.number().int().positive(),
  name: z.string().trim().min(1, "Name is required").max(120),
  monthlyAmount: moneyAmountCentsSchema,
  monthsLeft: z.coerce.number().int().min(1).max(600),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date"),
});

export const updateFinCardInstallmentSchema =
  createFinCardInstallmentSchema.omit({ cardId: true }).and(
    z.object({
      id: z.coerce.number().int().positive(),
      archived: z.coerce.boolean().optional(),
    }),
  );

export const finCardInstallmentIdSchema = z.object({
  id: z.coerce.number().int().positive(),
});


/** Written month plan (markdown) saved from /money/plan. */
export const saveFinMonthPlanSchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/, "Month must be YYYY-MM"),
  content: z
    .string()
    .trim()
    .min(1, "Plan can't be empty")
    .max(20000, "Plan must be 20,000 characters or fewer"),
});

/** Expected paycheck (USD) shown on /money/plan until marked received. */
export const createFinExpectedIncomeSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date"),
  amount: moneyAmountCentsSchema,
  note: optionalNote,
});

export const setFinExpectedIncomeReceivedSchema = z.object({
  id: z.coerce.number().int().positive(),
  received: z.boolean(),
});

export const finExpectedIncomeIdSchema = z.object({
  id: z.coerce.number().int().positive(),
});
