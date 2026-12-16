"use server";

import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import { db } from "@/db";
import {
  finAccounts,
  finCardInstallments,
  finCategories,
  finCategoryRules,
  finGoals,
  finLoans,
  finRecurring,
  finTransactions,
} from "@/db/schema";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import { requireSession } from "@/lib/auth";
import {
  checkBudgetAlertsForCategories,
  checkBudgetAlertsForCategory,
  sendBudgetAlertsToTelegram,
} from "@/lib/money/budget-alerts";
import { checkAndSendCardUtilizationAlerts } from "@/lib/money/card-alerts";
import { markBillPaid, undoBillPaid } from "@/lib/money/bill-payment";
import { advanceCardNextPaymentDue } from "@/lib/money/cards";
import { convertAmountToUsdCents, fxRateToUsd } from "@/lib/money/fx";
import { getOrCreateFinSettings } from "@/lib/money/queries";
import {
  advanceRecurringDate,
  type RecurringCycle,
  type RecurringType,
} from "@/lib/money/recurring";
import {
  createFinCardInstallmentSchema,
  createFinCardSchema,
  createFinExpectedIncomeSchema,
  createFinCategoryRuleSchema,
  createFinCategorySchema,
  createFinGoalContributionSchema,
  createFinGoalSchema,
  createFinLoanPaymentSchema,
  createFinLoanSchema,
  createFinRecurringSchema,
  createFinTransactionSchema,
  deleteFinCategoryRuleSchema,
  deleteFinTransactionSchema,
  finCardIdSchema,
  finExpectedIncomeIdSchema,
  setFinExpectedIncomeReceivedSchema,
  finCardInstallmentIdSchema,
  finCategoryIdSchema,
  finGoalIdSchema,
  finLoanIdSchema,
  finRecurringIdSchema,
  finRecurringPaidSchema,
  undoFinRecurringPaidSchema,
  importFinTransactionsSchema,
  payCreditCardSchema,
  updateFinCardInstallmentSchema,
  updateFinCardSchema,
  updateFinCategoryRuleSchema,
  updateFinCategorySchema,
  updateFinGoalSchema,
  updateFinLoanSchema,
  updateFinRecurringSchema,
  saveFinMonthPlanSchema,
  updateFinTransactionSchema,
} from "@/lib/validators";
import {
  createExpectedIncome,
  deleteExpectedIncome,
  setExpectedIncomeReceived,
} from "@/lib/money/expected-income-queries";
import { upsertSavedMonthPlan } from "@/lib/money/saved-plan-queries";

function revalidateMoneyPaths() {
  revalidatePath("/money");
  revalidatePath("/money/plan");
  revalidatePath("/money/cards");
  revalidatePath("/money/transactions");
  revalidatePath("/money/recurring");
  revalidatePath("/money/loans");
  revalidatePath("/money/goals");
  revalidatePath("/money/settings");
  revalidatePath("/reports");
}

async function assertAccount(accountId: number) {
  const [account] = await db
    .select({ id: finAccounts.id, archived: finAccounts.archived })
    .from(finAccounts)
    .where(eq(finAccounts.id, accountId))
    .limit(1);
  if (!account || account.archived) return null;
  return account;
}

async function assertCategory(
  categoryId: number,
  kind: "income" | "expense",
) {
  const [category] = await db
    .select({
      id: finCategories.id,
      kind: finCategories.kind,
      archived: finCategories.archived,
    })
    .from(finCategories)
    .where(eq(finCategories.id, categoryId))
    .limit(1);
  if (!category || category.archived) return null;
  if (category.kind !== kind) return null;
  return category;
}

function kindForRecurringType(type: RecurringType): "income" | "expense" {
  return type === "income" ? "income" : "expense";
}

export async function createFinTransaction(
  input: unknown,
): Promise<ActionResult> {
  await requireSession();

  const parsed = createFinTransactionSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Invalid transaction");
  }

  const data = parsed.data;
  const account = await assertAccount(data.accountId);
  if (!account) return fail("Account not found");

  const category = await assertCategory(data.categoryId, data.kind);
  if (!category) {
    return fail("Category must match the transaction kind");
  }

  const settings = await getOrCreateFinSettings();
  const amountUsdCents = convertAmountToUsdCents(
    data.amount,
    data.currency,
    settings.rates,
  );
  const rate = fxRateToUsd(data.currency, settings.rates);

  await db.insert(finTransactions).values({
    date: data.date,
    kind: data.kind,
    amountCents: data.amount,
    currency: data.currency,
    fxRateToUsd: String(rate),
    amountUsdCents,
    accountId: data.accountId,
    categoryId: data.categoryId,
    note: data.note,
    source: "web",
    isOpeningBalance: data.isOpeningBalance ?? false,
  });

  let alerts: string[] | undefined;
  if (data.kind === "expense") {
    const budgetAlerts = await checkBudgetAlertsForCategory(data.categoryId);
    if (budgetAlerts.length > 0) {
      alerts = budgetAlerts.map((a) => a.message);
      await sendBudgetAlertsToTelegram(budgetAlerts);
    }
    const cardAlerts = await checkAndSendCardUtilizationAlerts([
      data.accountId,
    ]);
    if (cardAlerts.length > 0) {
      alerts = [...(alerts ?? []), ...cardAlerts];
    }
  }

  revalidateMoneyPaths();
  return ok(alerts ? { alerts } : undefined);
}

/** Pay a credit card via transfer from checking/savings (not an expense). */
export async function payCreditCard(input: unknown): Promise<ActionResult> {
  await requireSession();
  const parsed = payCreditCardSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Invalid payment");
  }

  const data = parsed.data;
  if (data.cardAccountId === data.fromAccountId) {
    return fail("Choose a different account to pay from");
  }

  const [card] = await db
    .select({
      id: finAccounts.id,
      type: finAccounts.type,
      archived: finAccounts.archived,
      dueDay: finAccounts.dueDay,
      nextPaymentDueDate: finAccounts.nextPaymentDueDate,
    })
    .from(finAccounts)
    .where(eq(finAccounts.id, data.cardAccountId))
    .limit(1);
  if (!card || card.archived || card.type !== "credit_card") {
    return fail("Credit card not found");
  }

  const from = await assertAccount(data.fromAccountId);
  if (!from) return fail("From account not found");

  const settings = await getOrCreateFinSettings();
  const amountUsdCents = convertAmountToUsdCents(
    data.amount,
    data.currency,
    settings.rates,
  );
  const rate = fxRateToUsd(data.currency, settings.rates);

  await db.insert(finTransactions).values({
    date: data.date,
    kind: "transfer",
    amountCents: data.amount,
    currency: data.currency,
    fxRateToUsd: String(rate),
    amountUsdCents,
    accountId: data.fromAccountId,
    toAccountId: data.cardAccountId,
    note: data.note ?? "Credit card payment",
    source: "web",
  });

  // A payment covers this cycle: move the next payment due date forward a month.
  const nextPaymentDueDate = advanceCardNextPaymentDue({
    nextPaymentDueDate: card.nextPaymentDueDate,
    dueDay: card.dueDay,
  });
  if (nextPaymentDueDate) {
    await db
      .update(finAccounts)
      .set({ nextPaymentDueDate })
      .where(eq(finAccounts.id, data.cardAccountId));
  }

  await checkAndSendCardUtilizationAlerts([data.cardAccountId]);

  revalidateMoneyPaths();
  return ok();
}

export async function updateFinTransaction(
  input: unknown,
): Promise<ActionResult> {
  await requireSession();

  const parsed = updateFinTransactionSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Invalid transaction");
  }

  const data = parsed.data;
  const [existing] = await db
    .select({
      id: finTransactions.id,
      kind: finTransactions.kind,
    })
    .from(finTransactions)
    .where(and(eq(finTransactions.id, data.id)))
    .limit(1);

  if (!existing) return fail("Transaction not found");
  if (existing.kind !== "income" && existing.kind !== "expense") {
    return fail("Only income and expense transactions can be edited here");
  }

  const account = await assertAccount(data.accountId);
  if (!account) return fail("Account not found");

  const category = await assertCategory(data.categoryId, data.kind);
  if (!category) {
    return fail("Category must match the transaction kind");
  }

  const settings = await getOrCreateFinSettings();
  const amountUsdCents = convertAmountToUsdCents(
    data.amount,
    data.currency,
    settings.rates,
  );
  const rate = fxRateToUsd(data.currency, settings.rates);

  await db
    .update(finTransactions)
    .set({
      date: data.date,
      kind: data.kind,
      amountCents: data.amount,
      currency: data.currency,
      fxRateToUsd: String(rate),
      amountUsdCents,
      accountId: data.accountId,
      categoryId: data.categoryId,
      note: data.note,
      ...(data.isOpeningBalance !== undefined
        ? { isOpeningBalance: data.isOpeningBalance }
        : {}),
    })
    .where(eq(finTransactions.id, data.id));

  revalidateMoneyPaths();
  return ok();
}

export async function deleteFinTransaction(
  input: unknown,
): Promise<ActionResult> {
  await requireSession();

  const parsed = deleteFinTransactionSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Invalid transaction");
  }

  const [existing] = await db
    .select({
      id: finTransactions.id,
      kind: finTransactions.kind,
    })
    .from(finTransactions)
    .where(eq(finTransactions.id, parsed.data.id))
    .limit(1);

  if (!existing) return fail("Transaction not found");
  if (existing.kind !== "income" && existing.kind !== "expense") {
    return fail("Only income and expense transactions can be deleted here");
  }

  await db
    .delete(finTransactions)
    .where(eq(finTransactions.id, parsed.data.id));

  revalidateMoneyPaths();
  return ok();
}

// ---------------------------------------------------------------------------
// Recurring
// ---------------------------------------------------------------------------

export async function createFinRecurring(
  input: unknown,
): Promise<ActionResult> {
  await requireSession();

  const parsed = createFinRecurringSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Invalid recurring item");
  }

  const data = parsed.data;
  const kind = kindForRecurringType(data.type);

  if (data.accountId != null) {
    const account = await assertAccount(data.accountId);
    if (!account) return fail("Account not found");
  }
  if (data.categoryId != null) {
    const category = await assertCategory(data.categoryId, kind);
    if (!category) return fail("Category must match the recurring kind");
  }

  await db.insert(finRecurring).values({
    name: data.name,
    type: data.type,
    kind,
    amountCents: data.amount,
    currency: data.currency,
    cycle: data.cycle,
    nextDate: data.nextDate,
    categoryId: data.categoryId ?? null,
    accountId: data.accountId ?? null,
    remindDaysBefore: data.remindDaysBefore,
    autoLog: data.autoLog,
    active: true,
    notes: data.notes,
  });

  revalidateMoneyPaths();
  return ok();
}

export async function updateFinRecurring(
  input: unknown,
): Promise<ActionResult> {
  await requireSession();

  const parsed = updateFinRecurringSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Invalid recurring item");
  }

  const data = parsed.data;
  const [existing] = await db
    .select({ id: finRecurring.id })
    .from(finRecurring)
    .where(eq(finRecurring.id, data.id))
    .limit(1);
  if (!existing) return fail("Recurring item not found");

  const kind = kindForRecurringType(data.type);
  if (data.accountId != null) {
    const account = await assertAccount(data.accountId);
    if (!account) return fail("Account not found");
  }
  if (data.categoryId != null) {
    const category = await assertCategory(data.categoryId, kind);
    if (!category) return fail("Category must match the recurring kind");
  }

  await db
    .update(finRecurring)
    .set({
      name: data.name,
      type: data.type,
      kind,
      amountCents: data.amount,
      currency: data.currency,
      cycle: data.cycle,
      nextDate: data.nextDate,
      categoryId: data.categoryId ?? null,
      accountId: data.accountId ?? null,
      remindDaysBefore: data.remindDaysBefore,
      autoLog: data.autoLog,
      notes: data.notes,
      ...(data.active !== undefined ? { active: data.active } : {}),
    })
    .where(eq(finRecurring.id, data.id));

  revalidateMoneyPaths();
  return ok();
}

export async function pauseFinRecurring(
  input: unknown,
): Promise<ActionResult> {
  await requireSession();

  const parsed = finRecurringIdSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Invalid recurring item");
  }

  const [existing] = await db
    .select({ id: finRecurring.id, active: finRecurring.active })
    .from(finRecurring)
    .where(eq(finRecurring.id, parsed.data.id))
    .limit(1);
  if (!existing) return fail("Recurring item not found");

  await db
    .update(finRecurring)
    .set({ active: !existing.active })
    .where(eq(finRecurring.id, parsed.data.id));

  revalidateMoneyPaths();
  return ok();
}

/**
 * Mark a recurring item paid: create a transaction (source recurring,
 * recurringId set) and advance nextDate by one cycle when paying the
 * occurrence nextDate points at.
 */
export async function markFinRecurringPaid(
  input: unknown,
): Promise<ActionResult> {
  await requireSession();

  const parsed = finRecurringPaidSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Invalid recurring item");
  }

  const result = await markBillPaid(parsed.data);
  if (!result.ok) return fail(result.error);

  revalidateMoneyPaths();
  return ok(result.alerts ? { alerts: result.alerts } : undefined);
}

/** Remove the payment for a plan row and restore nextDate when it had advanced. */
export async function undoFinRecurringPaid(
  input: unknown,
): Promise<ActionResult> {
  await requireSession();

  const parsed = undoFinRecurringPaidSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Invalid payment");
  }

  const result = await undoBillPaid({
    recurringId: parsed.data.id,
    transactionId: parsed.data.transactionId,
    dueDate: parsed.data.dueDate,
  });
  if (!result.ok) return fail(result.error);

  revalidateMoneyPaths();
  return ok();
}

/** Skip: advance nextDate without creating a transaction. */
export async function skipFinRecurring(
  input: unknown,
): Promise<ActionResult> {
  await requireSession();

  const parsed = finRecurringIdSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Invalid recurring item");
  }

  const [item] = await db
    .select()
    .from(finRecurring)
    .where(eq(finRecurring.id, parsed.data.id))
    .limit(1);
  if (!item) return fail("Recurring item not found");

  const nextDate = advanceRecurringDate(
    item.nextDate,
    item.cycle as RecurringCycle,
  );

  await db
    .update(finRecurring)
    .set({ nextDate })
    .where(eq(finRecurring.id, item.id));

  revalidateMoneyPaths();
  return ok();
}

// ---------------------------------------------------------------------------
// Loans
// ---------------------------------------------------------------------------

export async function createFinLoan(input: unknown): Promise<ActionResult> {
  await requireSession();

  const parsed = createFinLoanSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Invalid loan");
  }

  const data = parsed.data;
  const settings = await getOrCreateFinSettings();
  const rate = fxRateToUsd(data.currency, settings.rates);

  await db.insert(finLoans).values({
    name: data.name,
    lender: data.lender,
    direction: data.direction,
    principalCents: data.principal,
    currency: data.currency,
    fxRateToUsd: String(rate),
    startDate: data.startDate,
    interestRatePct:
      data.interestRatePct == null ? null : String(data.interestRatePct),
    plannedMonthlyPaymentCents: data.plannedMonthlyPayment,
    dueDay: data.dueDay,
    active: true,
    notes: data.notes,
  });

  revalidateMoneyPaths();
  return ok();
}

export async function updateFinLoan(input: unknown): Promise<ActionResult> {
  await requireSession();

  const parsed = updateFinLoanSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Invalid loan");
  }

  const data = parsed.data;
  const [existing] = await db
    .select({ id: finLoans.id })
    .from(finLoans)
    .where(eq(finLoans.id, data.id))
    .limit(1);
  if (!existing) return fail("Loan not found");

  const settings = await getOrCreateFinSettings();
  const rate = fxRateToUsd(data.currency, settings.rates);

  await db
    .update(finLoans)
    .set({
      name: data.name,
      lender: data.lender,
      direction: data.direction,
      principalCents: data.principal,
      currency: data.currency,
      fxRateToUsd: String(rate),
      startDate: data.startDate,
      interestRatePct:
        data.interestRatePct == null ? null : String(data.interestRatePct),
      plannedMonthlyPaymentCents: data.plannedMonthlyPayment,
      dueDay: data.dueDay,
      notes: data.notes,
      ...(data.active !== undefined ? { active: data.active } : {}),
    })
    .where(eq(finLoans.id, data.id));

  revalidateMoneyPaths();
  revalidatePath(`/money/loans/${data.id}`);
  return ok();
}

export async function createFinLoanPayment(
  input: unknown,
): Promise<ActionResult> {
  await requireSession();

  const parsed = createFinLoanPaymentSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Invalid payment");
  }

  const data = parsed.data;
  const [loan] = await db
    .select({ id: finLoans.id, active: finLoans.active })
    .from(finLoans)
    .where(eq(finLoans.id, data.loanId))
    .limit(1);
  if (!loan) return fail("Loan not found");

  const account = await assertAccount(data.accountId);
  if (!account) return fail("Account not found");

  const settings = await getOrCreateFinSettings();
  const rate = fxRateToUsd(data.currency, settings.rates);
  const amountUsdCents = convertAmountToUsdCents(
    data.amount,
    data.currency,
    settings.rates,
  );

  await db.insert(finTransactions).values({
    date: data.date,
    kind: "loan_payment",
    amountCents: data.amount,
    currency: data.currency,
    fxRateToUsd: String(rate),
    amountUsdCents,
    accountId: data.accountId,
    loanId: data.loanId,
    note: data.note,
    source: "web",
  });

  revalidateMoneyPaths();
  revalidatePath(`/money/loans/${data.loanId}`);
  return ok();
}

export async function toggleFinLoanActive(
  input: unknown,
): Promise<ActionResult> {
  await requireSession();

  const parsed = finLoanIdSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Invalid loan");
  }

  const [existing] = await db
    .select({ id: finLoans.id, active: finLoans.active })
    .from(finLoans)
    .where(eq(finLoans.id, parsed.data.id))
    .limit(1);
  if (!existing) return fail("Loan not found");

  await db
    .update(finLoans)
    .set({ active: !existing.active })
    .where(eq(finLoans.id, parsed.data.id));

  revalidateMoneyPaths();
  revalidatePath(`/money/loans/${parsed.data.id}`);
  return ok();
}

// ---------------------------------------------------------------------------
// Goals
// ---------------------------------------------------------------------------

export async function createFinGoal(input: unknown): Promise<ActionResult> {
  await requireSession();

  const parsed = createFinGoalSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Invalid goal");
  }

  const data = parsed.data;
  await db.insert(finGoals).values({
    name: data.name,
    targetCents: data.target,
    currency: data.currency,
    targetDate: data.targetDate,
    active: true,
  });

  revalidateMoneyPaths();
  return ok();
}

export async function updateFinGoal(input: unknown): Promise<ActionResult> {
  await requireSession();

  const parsed = updateFinGoalSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Invalid goal");
  }

  const data = parsed.data;
  const [existing] = await db
    .select({ id: finGoals.id })
    .from(finGoals)
    .where(eq(finGoals.id, data.id))
    .limit(1);
  if (!existing) return fail("Goal not found");

  await db
    .update(finGoals)
    .set({
      name: data.name,
      targetCents: data.target,
      currency: data.currency,
      targetDate: data.targetDate,
      ...(data.active !== undefined ? { active: data.active } : {}),
    })
    .where(eq(finGoals.id, data.id));

  revalidateMoneyPaths();
  return ok();
}

export async function createFinGoalContribution(
  input: unknown,
): Promise<ActionResult> {
  await requireSession();

  const parsed = createFinGoalContributionSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Invalid contribution");
  }

  const data = parsed.data;
  const [goal] = await db
    .select({ id: finGoals.id, active: finGoals.active })
    .from(finGoals)
    .where(eq(finGoals.id, data.goalId))
    .limit(1);
  if (!goal) return fail("Goal not found");

  const account = await assertAccount(data.accountId);
  if (!account) return fail("Account not found");

  const settings = await getOrCreateFinSettings();
  const rate = fxRateToUsd(data.currency, settings.rates);
  const amountUsdCents = convertAmountToUsdCents(
    data.amount,
    data.currency,
    settings.rates,
  );

  await db.insert(finTransactions).values({
    date: data.date,
    kind: "goal_contribution",
    amountCents: data.amount,
    currency: data.currency,
    fxRateToUsd: String(rate),
    amountUsdCents,
    accountId: data.accountId,
    goalId: data.goalId,
    note: data.note,
    source: "web",
  });

  revalidateMoneyPaths();
  return ok();
}

export async function toggleFinGoalActive(
  input: unknown,
): Promise<ActionResult> {
  await requireSession();

  const parsed = finGoalIdSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Invalid goal");
  }

  const [existing] = await db
    .select({ id: finGoals.id, active: finGoals.active })
    .from(finGoals)
    .where(eq(finGoals.id, parsed.data.id))
    .limit(1);
  if (!existing) return fail("Goal not found");

  await db
    .update(finGoals)
    .set({ active: !existing.active })
    .where(eq(finGoals.id, parsed.data.id));

  revalidateMoneyPaths();
  return ok();
}

export type ImportFinTransactionsResult =
  | { ok: true; imported: number; skipped: number; alerts?: string[] }
  | { ok: false; error: string };

/** Return which import hashes already exist (for preview greying). */
export async function findExistingImportHashes(
  hashes: unknown,
): Promise<{ ok: true; existing: string[] } | { ok: false; error: string }> {
  await requireSession();
  if (!Array.isArray(hashes)) {
    return { ok: false, error: "Invalid hashes" };
  }
  const cleaned = hashes
    .filter((h): h is string => typeof h === "string" && h.length === 64)
    .slice(0, 5000);
  if (cleaned.length === 0) return { ok: true, existing: [] };

  const rows = await db
    .select({ importHash: finTransactions.importHash })
    .from(finTransactions)
    .where(inArray(finTransactions.importHash, cleaned));

  return {
    ok: true,
    existing: rows
      .map((r) => r.importHash)
      .filter((h): h is string => typeof h === "string"),
  };
}

/** Confirm CSV import: insert non-duplicate rows in one batch. */
export async function importFinTransactions(
  input: unknown,
): Promise<ImportFinTransactionsResult> {
  await requireSession();

  const parsed = importFinTransactionsSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid import payload",
    };
  }

  const data = parsed.data;
  const account = await assertAccount(data.accountId);
  if (!account) return { ok: false, error: "Account not found" };

  const candidates = data.rows.filter((row) => !row.skip);
  if (candidates.length === 0) {
    return { ok: true, imported: 0, skipped: data.rows.length };
  }

  const hashes = candidates.map((row) => row.importHash);
  const existing = await db
    .select({ importHash: finTransactions.importHash })
    .from(finTransactions)
    .where(inArray(finTransactions.importHash, hashes));
  const existingSet = new Set(
    existing.map((row) => row.importHash).filter(Boolean),
  );

  const settings = await getOrCreateFinSettings();
  const rate = fxRateToUsd(data.currency, settings.rates);

  const toInsert = [];
  let skipped = data.rows.length - candidates.length;

  for (const row of candidates) {
    if (existingSet.has(row.importHash)) {
      skipped += 1;
      continue;
    }
    if (row.categoryId != null) {
      const category = await assertCategory(row.categoryId, row.kind);
      if (!category) {
        return {
          ok: false,
          error: "Category must match the transaction kind",
        };
      }
    }
    const amountUsdCents = convertAmountToUsdCents(
      row.amountCents,
      data.currency,
      settings.rates,
    );
    toInsert.push({
      date: row.date,
      kind: row.kind,
      amountCents: row.amountCents,
      currency: data.currency,
      fxRateToUsd: String(rate),
      amountUsdCents,
      accountId: data.accountId,
      categoryId: row.categoryId,
      note: row.note,
      source: "csv" as const,
      importHash: row.importHash,
    });
    existingSet.add(row.importHash);
  }

  if (toInsert.length > 0) {
    await db.insert(finTransactions).values(toInsert);
  }

  const expenseCategoryIds = toInsert
    .filter((row) => row.kind === "expense" && row.categoryId != null)
    .map((row) => row.categoryId as number);
  const budgetAlerts =
    await checkBudgetAlertsForCategories(expenseCategoryIds);
  if (budgetAlerts.length > 0) {
    await sendBudgetAlertsToTelegram(budgetAlerts);
  }

  revalidateMoneyPaths();
  return {
    ok: true,
    imported: toInsert.length,
    skipped,
    alerts:
      budgetAlerts.length > 0
        ? budgetAlerts.map((a) => a.message)
        : undefined,
  };
}

export async function createFinCategory(
  input: unknown,
): Promise<ActionResult> {
  await requireSession();
  const parsed = createFinCategorySchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Invalid category");
  }

  const data = parsed.data;
  const costType = data.kind === "expense" ? data.costType ?? null : null;
  const monthlyBudgetCents =
    data.kind === "expense" ? (data.monthlyBudget ?? null) : null;

  try {
    await db.insert(finCategories).values({
      name: data.name,
      kind: data.kind,
      costType,
      monthlyBudgetCents,
      archived: false,
    });
  } catch {
    return fail("A category with that name already exists");
  }

  revalidateMoneyPaths();
  return ok();
}

export async function updateFinCategory(
  input: unknown,
): Promise<ActionResult> {
  await requireSession();
  const parsed = updateFinCategorySchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Invalid category");
  }

  const data = parsed.data;
  const [existing] = await db
    .select({ id: finCategories.id })
    .from(finCategories)
    .where(eq(finCategories.id, data.id))
    .limit(1);
  if (!existing) return fail("Category not found");

  const costType = data.kind === "expense" ? data.costType ?? null : null;
  const monthlyBudgetCents =
    data.kind === "expense" ? (data.monthlyBudget ?? null) : null;

  try {
    await db
      .update(finCategories)
      .set({
        name: data.name,
        kind: data.kind,
        costType,
        monthlyBudgetCents,
        ...(data.archived != null ? { archived: data.archived } : {}),
      })
      .where(eq(finCategories.id, data.id));
  } catch {
    return fail("A category with that name already exists");
  }

  revalidateMoneyPaths();
  return ok();
}

export async function archiveFinCategory(
  input: unknown,
): Promise<ActionResult> {
  await requireSession();
  const parsed = finCategoryIdSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Invalid category");
  }

  const [existing] = await db
    .select({ id: finCategories.id })
    .from(finCategories)
    .where(eq(finCategories.id, parsed.data.id))
    .limit(1);
  if (!existing) return fail("Category not found");

  await db
    .update(finCategories)
    .set({ archived: true })
    .where(eq(finCategories.id, parsed.data.id));

  revalidateMoneyPaths();
  return ok();
}

export async function createFinCategoryRule(
  input: unknown,
): Promise<ActionResult> {
  await requireSession();
  const parsed = createFinCategoryRuleSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Invalid rule");
  }

  const category = await assertCategoryExists(parsed.data.categoryId);
  if (!category) return fail("Category not found");

  await db.insert(finCategoryRules).values({
    pattern: parsed.data.pattern,
    categoryId: parsed.data.categoryId,
  });

  revalidateMoneyPaths();
  return ok();
}

export async function updateFinCategoryRule(
  input: unknown,
): Promise<ActionResult> {
  await requireSession();
  const parsed = updateFinCategoryRuleSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Invalid rule");
  }

  const [existing] = await db
    .select({ id: finCategoryRules.id })
    .from(finCategoryRules)
    .where(eq(finCategoryRules.id, parsed.data.id))
    .limit(1);
  if (!existing) return fail("Rule not found");

  const category = await assertCategoryExists(parsed.data.categoryId);
  if (!category) return fail("Category not found");

  await db
    .update(finCategoryRules)
    .set({
      pattern: parsed.data.pattern,
      categoryId: parsed.data.categoryId,
    })
    .where(eq(finCategoryRules.id, parsed.data.id));

  revalidateMoneyPaths();
  return ok();
}

export async function deleteFinCategoryRule(
  input: unknown,
): Promise<ActionResult> {
  await requireSession();
  const parsed = deleteFinCategoryRuleSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Invalid rule");
  }

  const [existing] = await db
    .select({ id: finCategoryRules.id })
    .from(finCategoryRules)
    .where(eq(finCategoryRules.id, parsed.data.id))
    .limit(1);
  if (!existing) return fail("Rule not found");

  await db
    .delete(finCategoryRules)
    .where(eq(finCategoryRules.id, parsed.data.id));

  revalidateMoneyPaths();
  return ok();
}

async function assertCategoryExists(categoryId: number) {
  const [category] = await db
    .select({ id: finCategories.id })
    .from(finCategories)
    .where(eq(finCategories.id, categoryId))
    .limit(1);
  return category ?? null;
}

async function assertCreditCard(cardId: number) {
  const [card] = await db
    .select({ id: finAccounts.id, archived: finAccounts.archived })
    .from(finAccounts)
    .where(
      and(eq(finAccounts.id, cardId), eq(finAccounts.type, "credit_card")),
    )
    .limit(1);
  if (!card || card.archived) return null;
  return card;
}

export async function createFinCard(input: unknown): Promise<ActionResult> {
  await requireSession();
  const parsed = createFinCardSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Invalid card");
  }
  const data = parsed.data;

  try {
    await db.insert(finAccounts).values({
      name: data.name,
      type: "credit_card",
      currency: data.currency,
      openingBalanceCents: 0,
      archived: false,
      creditLimitCents: data.creditLimit ?? null,
      statementDay: data.statementDay ?? null,
      dueDay: data.dueDay ?? null,
      aprPct: data.aprPct != null ? String(data.aprPct) : null,
      minPaymentCents: data.minPayment ?? null,
      plannedPaymentCents: data.plannedPayment ?? null,
      nextPaymentDueDate: data.nextPaymentDueDate ?? null,
      last4: data.last4 ?? null,
    });
  } catch {
    return fail("A card with that name already exists");
  }

  revalidateMoneyPaths();
  return ok();
}

export async function updateFinCard(input: unknown): Promise<ActionResult> {
  await requireSession();
  const parsed = updateFinCardSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Invalid card");
  }
  const data = parsed.data;
  const card = await assertCreditCard(data.id);
  if (!card) return fail("Credit card not found");

  try {
    await db
      .update(finAccounts)
      .set({
        name: data.name,
        currency: data.currency,
        creditLimitCents: data.creditLimit ?? null,
        statementDay: data.statementDay ?? null,
        dueDay: data.dueDay ?? null,
        aprPct: data.aprPct != null ? String(data.aprPct) : null,
        minPaymentCents: data.minPayment ?? null,
        plannedPaymentCents: data.plannedPayment ?? null,
        nextPaymentDueDate: data.nextPaymentDueDate ?? null,
        last4: data.last4 ?? null,
      })
      .where(eq(finAccounts.id, data.id));
  } catch {
    return fail("A card with that name already exists");
  }

  revalidatePath(`/money/cards/${data.id}`);
  revalidateMoneyPaths();
  return ok();
}

export async function createFinCardInstallment(
  input: unknown,
): Promise<ActionResult> {
  await requireSession();
  const parsed = createFinCardInstallmentSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Invalid installment");
  }
  const data = parsed.data;
  const card = await assertCreditCard(data.cardId);
  if (!card) return fail("Credit card not found");

  await db.insert(finCardInstallments).values({
    cardId: data.cardId,
    name: data.name,
    monthlyCents: data.monthlyAmount,
    monthsLeft: data.monthsLeft,
    startDate: data.startDate,
    archived: false,
  });

  revalidatePath(`/money/cards/${data.cardId}`);
  revalidateMoneyPaths();
  return ok();
}

export async function updateFinCardInstallment(
  input: unknown,
): Promise<ActionResult> {
  await requireSession();
  const parsed = updateFinCardInstallmentSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Invalid installment");
  }
  const data = parsed.data;
  const [existing] = await db
    .select()
    .from(finCardInstallments)
    .where(eq(finCardInstallments.id, data.id))
    .limit(1);
  if (!existing) return fail("Installment not found");

  await db
    .update(finCardInstallments)
    .set({
      name: data.name,
      monthlyCents: data.monthlyAmount,
      monthsLeft: data.monthsLeft,
      startDate: data.startDate,
      ...(data.archived != null ? { archived: data.archived } : {}),
    })
    .where(eq(finCardInstallments.id, data.id));

  revalidatePath(`/money/cards/${existing.cardId}`);
  revalidateMoneyPaths();
  return ok();
}

export async function archiveFinCardInstallment(
  input: unknown,
): Promise<ActionResult> {
  await requireSession();
  const parsed = finCardInstallmentIdSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Invalid installment");
  }
  const [existing] = await db
    .select()
    .from(finCardInstallments)
    .where(eq(finCardInstallments.id, parsed.data.id))
    .limit(1);
  if (!existing) return fail("Installment not found");

  await db
    .update(finCardInstallments)
    .set({ archived: true })
    .where(eq(finCardInstallments.id, parsed.data.id));

  revalidatePath(`/money/cards/${existing.cardId}`);
  revalidateMoneyPaths();
  return ok();
}

export async function archiveFinCard(input: unknown): Promise<ActionResult> {
  await requireSession();
  const parsed = finCardIdSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Invalid card");
  }
  const card = await assertCreditCard(parsed.data.id);
  if (!card) return fail("Credit card not found");

  await db
    .update(finAccounts)
    .set({ archived: true })
    .where(eq(finAccounts.id, parsed.data.id));

  revalidateMoneyPaths();
  return ok();
}

// ---------------------------------------------------------------------------
// Written month plan (also saved by Claude via MCP fin_save_month_plan)
// ---------------------------------------------------------------------------

export async function saveFinMonthPlan(input: unknown): Promise<ActionResult> {
  await requireSession();
  const parsed = saveFinMonthPlanSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Invalid plan");
  }
  await upsertSavedMonthPlan(parsed.data.month, parsed.data.content);
  revalidatePath("/money/plan");
  return ok();
}

// ---------------------------------------------------------------------------
// Expected paychecks (counted in the plan's "Clear the cards" math)
// ---------------------------------------------------------------------------

export async function createFinExpectedIncome(
  input: unknown,
): Promise<ActionResult> {
  await requireSession();
  const parsed = createFinExpectedIncomeSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Invalid paycheck");
  }
  await createExpectedIncome({
    date: parsed.data.date,
    amountCents: parsed.data.amount,
    note: parsed.data.note,
  });
  revalidatePath("/money/plan");
  return ok();
}

/** Mark an expected paycheck received (or undo) so it is not counted twice. */
export async function setFinExpectedIncomeReceived(
  input: unknown,
): Promise<ActionResult> {
  await requireSession();
  const parsed = setFinExpectedIncomeReceivedSchema.safeParse(input);
  if (!parsed.success) return fail("Invalid paycheck");
  const found = await setExpectedIncomeReceived(
    parsed.data.id,
    parsed.data.received,
  );
  if (!found) return fail("Paycheck not found");
  revalidatePath("/money/plan");
  return ok();
}

export async function deleteFinExpectedIncome(
  input: unknown,
): Promise<ActionResult> {
  await requireSession();
  const parsed = finExpectedIncomeIdSchema.safeParse(input);
  if (!parsed.success) return fail("Invalid paycheck");
  const found = await deleteExpectedIncome(parsed.data.id);
  if (!found) return fail("Paycheck not found");
  revalidatePath("/money/plan");
  return ok();
}
