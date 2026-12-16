import { and, asc, desc, eq, gte, ilike, inArray, lte } from "drizzle-orm";

import { db } from "@/db";
import {
  finAccounts,
  finCardInstallments,
  finCategories,
  finLoans,
  finRecurring,
  finTransactions,
} from "@/db/schema";
import {
  getSavedMonthPlan,
  upsertSavedMonthPlan,
} from "@/lib/money/saved-plan-queries";
import {
  addMonths,
  currentMonthKey,
  isMonthKey,
  monthEnd,
  monthStart,
  todayStr,
} from "@/lib/dates";
import {
  checkBudgetAlertsForCategory,
  sendBudgetAlertsToTelegram,
} from "@/lib/money/budget-alerts";
import {
  computeFixedVariableSplit,
  computeMonthKpis,
} from "@/lib/money/dashboard";
import { formatMoney } from "@/lib/money/format";
import { convertAmountToUsdCents, fxRateToUsd } from "@/lib/money/fx";
import { listFinGoals } from "@/lib/money/goal-queries";
import { listFinLoans } from "@/lib/money/loan-queries";
import { getOrCreateFinSettings } from "@/lib/money/queries";
import { listFinRecurring } from "@/lib/money/recurring-queries";
import { McpToolError } from "@/lib/mcp/service";

import { listCreditCards } from "@/lib/money/card-queries";
import { checkAndSendCardUtilizationAlerts } from "@/lib/money/card-alerts";
import { markBillPaid } from "@/lib/money/bill-payment";
import { sumLoanPaymentsUsdCents } from "@/lib/money/loan-spending";
import {
  excludeOpeningBalance,
  SPENDING_KINDS,
  summaryTransactions,
} from "@/lib/money/opening";
import { getMonthPlan } from "@/lib/money/plan-queries";

import type {
  FinAddCardInput,
  FinAddCardInstallmentInput,
  FinAddCategoryInput,
  FinAddLoanInput,
  FinAddLoanPaymentInput,
  FinAddRecurringInput,
  FinAddTransactionInput,
  FinGetSavedMonthPlanInput,
  FinSaveMonthPlanInput,
  FinUpdateLoanInput,
  FinUpdateRecurringInput,
  FinListCategoriesInput,
  FinListRecurringInput,
  FinListTransactionsInput,
  FinMarkBillPaidInput,
  FinMonthPlanInput,
  FinMonthSummaryInput,
  FinSetBudgetInput,
  FinUpdateCardInput,
} from "./finance-schemas";

function moneyPayload(cents: number, currency = "USD") {
  return {
    cents,
    formatted: formatMoney(cents, currency),
  };
}

async function sumKind(
  kind: "income" | "expense",
  from: string,
  to: string,
): Promise<number> {
  const rows = await db
    .select({
      amountUsdCents: finTransactions.amountUsdCents,
    })
    .from(finTransactions)
    .where(
      and(
        summaryTransactions(kind),
        gte(finTransactions.date, from),
        lte(finTransactions.date, to),
      ),
    );
  return rows.reduce((sum, row) => sum + row.amountUsdCents, 0);
}

export async function finMonthSummary(input: FinMonthSummaryInput) {
  const month =
    input.month && isMonthKey(input.month) ? input.month : currentMonthKey();
  const from = monthStart(month);
  const to = monthEnd(month);
  const prevMonth = addMonths(month, -1);
  const prevFrom = monthStart(prevMonth);
  const prevTo = monthEnd(prevMonth);

  const [income, spent, prevIncome, prevSpent] = await Promise.all([
    sumKind("income", from, to),
    sumKind("expense", from, to),
    sumKind("income", prevFrom, prevTo),
    sumKind("expense", prevFrom, prevTo),
  ]);

  const kpis = computeMonthKpis(income, spent);
  const prevKpis = computeMonthKpis(prevIncome, prevSpent);

  const categories = await db
    .select({
      id: finCategories.id,
      name: finCategories.name,
      costType: finCategories.costType,
      budget: finCategories.monthlyBudgetCents,
    })
    .from(finCategories)
    .where(
      and(eq(finCategories.kind, "expense"), eq(finCategories.archived, false)),
    );

  const spentRows = await db
    .select({
      categoryId: finTransactions.categoryId,
      amountUsdCents: finTransactions.amountUsdCents,
    })
    .from(finTransactions)
    .where(
      and(
        eq(finTransactions.kind, "expense"),
        excludeOpeningBalance,
        gte(finTransactions.date, from),
        lte(finTransactions.date, to),
      ),
    );

  const spentByCat = new Map<number, number>();
  for (const row of spentRows) {
    if (row.categoryId == null) continue;
    spentByCat.set(
      row.categoryId,
      (spentByCat.get(row.categoryId) ?? 0) + row.amountUsdCents,
    );
  }

  const byCategory = categories
    .map((cat) => {
      const spentUsd = spentByCat.get(cat.id) ?? 0;
      return {
        name: cat.name,
        costType: cat.costType,
        spent: moneyPayload(spentUsd),
        budget:
          cat.budget != null ? moneyPayload(cat.budget) : null,
      };
    })
    .filter((row) => row.spent.cents > 0 || row.budget != null);

  // Loan payments are spending with no category: a fixed cost.
  const loanPaymentsUsdCents = await sumLoanPaymentsUsdCents(from, to);
  const split = computeFixedVariableSplit([
    ...byCategory.map((row) => ({
      costType: row.costType,
      spentUsdCents: row.spent.cents,
    })),
    { costType: "fixed", spentUsdCents: loanPaymentsUsdCents },
  ]);

  return {
    month,
    income: moneyPayload(kpis.incomeUsdCents),
    spent: moneyPayload(kpis.spentUsdCents),
    net: moneyPayload(kpis.netUsdCents),
    savingsRatePercent: kpis.savingsRatePercent,
    fixed: moneyPayload(split.fixedUsdCents),
    variable: moneyPayload(split.variableUsdCents),
    byCategory,
    previousMonth: {
      month: prevMonth,
      income: moneyPayload(prevKpis.incomeUsdCents),
      spent: moneyPayload(prevKpis.spentUsdCents),
      net: moneyPayload(prevKpis.netUsdCents),
    },
  };
}

export async function finListTransactions(input: FinListTransactionsInput) {
  const from = input.from ?? monthStart(currentMonthKey());
  const to = input.to ?? monthEnd(currentMonthKey());
  if (from > to) throw new McpToolError("from must be ≤ to");

  const conditions = [
    gte(finTransactions.date, from),
    lte(finTransactions.date, to),
  ];

  // "expense" includes loan payments (spending). "all" also lists transfers
  // (card payments), which are not income or spending.
  if (input.kind === "income") {
    conditions.push(eq(finTransactions.kind, "income"));
  } else if (input.kind === "expense") {
    conditions.push(inArray(finTransactions.kind, [...SPENDING_KINDS]));
  } else {
    conditions.push(
      inArray(finTransactions.kind, [
        "income",
        ...SPENDING_KINDS,
        "transfer",
      ]),
    );
  }

  if (input.categoryName) {
    const [cat] = await db
      .select({ id: finCategories.id })
      .from(finCategories)
      .where(ilike(finCategories.name, input.categoryName))
      .limit(1);
    if (!cat) throw new McpToolError(`Category not found: ${input.categoryName}`);
    conditions.push(eq(finTransactions.categoryId, cat.id));
  }

  const rows = await db
    .select({
      id: finTransactions.id,
      date: finTransactions.date,
      kind: finTransactions.kind,
      amountCents: finTransactions.amountCents,
      currency: finTransactions.currency,
      amountUsdCents: finTransactions.amountUsdCents,
      note: finTransactions.note,
      isOpeningBalance: finTransactions.isOpeningBalance,
      categoryName: finCategories.name,
      accountName: finAccounts.name,
    })
    .from(finTransactions)
    .leftJoin(
      finCategories,
      eq(finTransactions.categoryId, finCategories.id),
    )
    .leftJoin(finAccounts, eq(finTransactions.accountId, finAccounts.id))
    .where(and(...conditions))
    .orderBy(desc(finTransactions.date), desc(finTransactions.id))
    .limit(input.limit);

  return {
    from,
    to,
    count: rows.length,
    transactions: rows.map((row) => ({
      id: row.id,
      date: row.date,
      kind: row.kind,
      amount: moneyPayload(row.amountCents, row.currency),
      amountUsd: moneyPayload(row.amountUsdCents),
      categoryName: row.categoryName,
      accountName: row.accountName,
      note: row.note,
      isOpeningBalance: row.isOpeningBalance,
    })),
  };
}

export async function finAddTransaction(input: FinAddTransactionInput) {
  const settings = await getOrCreateFinSettings();
  const date = input.date ?? todayStr();

  const [category] = await db
    .select()
    .from(finCategories)
    .where(
      and(
        ilike(finCategories.name, input.categoryName),
        eq(finCategories.kind, input.kind),
        eq(finCategories.archived, false),
      ),
    )
    .limit(1);
  if (!category) {
    throw new McpToolError(
      `Category "${input.categoryName}" not found for kind ${input.kind}`,
    );
  }

  let account;
  if (input.accountName) {
    [account] = await db
      .select()
      .from(finAccounts)
      .where(
        and(
          ilike(finAccounts.name, input.accountName),
          eq(finAccounts.archived, false),
        ),
      )
      .limit(1);
  } else {
    [account] = await db
      .select()
      .from(finAccounts)
      .where(
        and(eq(finAccounts.type, "checking"), eq(finAccounts.archived, false)),
      )
      .orderBy(asc(finAccounts.id))
      .limit(1);
    if (!account) {
      [account] = await db
        .select()
        .from(finAccounts)
        .where(eq(finAccounts.archived, false))
        .orderBy(asc(finAccounts.id))
        .limit(1);
    }
  }
  if (!account) throw new McpToolError("No account found");

  const rate = fxRateToUsd(input.currency, settings.rates);
  const amountUsdCents = convertAmountToUsdCents(
    input.amount,
    input.currency,
    settings.rates,
  );

  const [inserted] = await db
    .insert(finTransactions)
    .values({
      date,
      kind: input.kind,
      amountCents: input.amount,
      currency: input.currency,
      fxRateToUsd: String(rate),
      amountUsdCents,
      accountId: account.id,
      categoryId: category.id,
      note: input.note,
      source: "mcp",
      isOpeningBalance: input.isOpeningBalance ?? false,
    })
    .returning({ id: finTransactions.id });

  let alerts: string[] | undefined;
  if (input.kind === "expense") {
    const budgetAlerts = await checkBudgetAlertsForCategory(category.id);
    if (budgetAlerts.length > 0) {
      alerts = budgetAlerts.map((a) => a.message);
      await sendBudgetAlertsToTelegram(budgetAlerts);
    }
    const cardAlerts = await checkAndSendCardUtilizationAlerts([account.id]);
    if (cardAlerts.length > 0) {
      alerts = [...(alerts ?? []), ...cardAlerts];
    }
  }

  return {
    id: inserted.id,
    date,
    kind: input.kind,
    amount: moneyPayload(input.amount, input.currency),
    amountUsd: moneyPayload(amountUsdCents),
    categoryName: category.name,
    accountName: account.name,
    alerts,
  };
}

export async function finListRecurring(input: FinListRecurringInput) {
  const data = await listFinRecurring({ activeOnly: input.activeOnly });
  return {
    totals: {
      subscriptionsMonthly: moneyPayload(
        data.totals.subscriptionsMonthlyUsdCents,
      ),
      billsMonthly: moneyPayload(data.totals.billsMonthlyUsdCents),
      incomeMonthly: moneyPayload(data.totals.incomeMonthlyUsdCents),
    },
    items: data.rows.map((row) => ({
      id: row.id,
      name: row.name,
      type: row.type,
      cycle: row.cycle,
      nextDate: row.nextDate,
      active: row.active,
      amount: moneyPayload(row.amountCents, row.currency),
      monthlyEquivalent: moneyPayload(row.monthlyEquivalentUsdCents),
    })),
  };
}

export async function finListLoans() {
  const loans = await listFinLoans({ activeOnly: true });
  return {
    loans: loans.map((loan) => ({
      id: loan.id,
      name: loan.name,
      direction: loan.direction,
      lender: loan.lender,
      remaining: moneyPayload(loan.derived.remainingCents, loan.currency),
      plannedMonthlyPayment:
        loan.plannedMonthlyPaymentCents != null
          ? moneyPayload(loan.plannedMonthlyPaymentCents, loan.currency)
          : null,
      dueDay: loan.dueDay,
      interestRatePct:
        loan.interestRatePct != null ? Number(loan.interestRatePct) : null,
      paidPercent: loan.derived.paidPercent,
      projectedPayoffMonth: loan.derived.projectedPayoffMonth,
    })),
  };
}

export async function finAddLoanPayment(input: FinAddLoanPaymentInput) {
  const [loan] = await db
    .select()
    .from(finLoans)
    .where(ilike(finLoans.name, input.loanName))
    .limit(1);
  if (!loan) throw new McpToolError(`Loan not found: ${input.loanName}`);

  const [account] = await db
    .select()
    .from(finAccounts)
    .where(
      and(eq(finAccounts.type, "checking"), eq(finAccounts.archived, false)),
    )
    .orderBy(asc(finAccounts.id))
    .limit(1);
  if (!account) throw new McpToolError("No checking account found");

  const settings = await getOrCreateFinSettings();
  const currency = loan.currency;
  const rate = fxRateToUsd(currency, settings.rates);
  const amountUsdCents = convertAmountToUsdCents(
    input.amount,
    currency,
    settings.rates,
  );
  const date = input.date ?? todayStr();

  const [inserted] = await db
    .insert(finTransactions)
    .values({
      date,
      kind: "loan_payment",
      amountCents: input.amount,
      currency,
      fxRateToUsd: String(rate),
      amountUsdCents,
      accountId: account.id,
      loanId: loan.id,
      note: input.note,
      source: "mcp",
    })
    .returning({ id: finTransactions.id });

  return {
    id: inserted.id,
    loanName: loan.name,
    date,
    amount: moneyPayload(input.amount, currency),
  };
}

export async function finListGoals() {
  const goals = await listFinGoals({ activeOnly: true });
  return {
    goals: goals.map((goal) => ({
      id: goal.id,
      name: goal.name,
      target: moneyPayload(goal.targetCents, goal.currency),
      contributed: moneyPayload(goal.derived.contributedCents, goal.currency),
      progressPercent: goal.derived.progressPercent,
      targetDate: goal.targetDate,
    })),
  };
}

export async function finSetBudget(input: FinSetBudgetInput) {
  const [category] = await db
    .select()
    .from(finCategories)
    .where(
      and(
        ilike(finCategories.name, input.categoryName),
        eq(finCategories.kind, "expense"),
        eq(finCategories.archived, false),
      ),
    )
    .limit(1);
  if (!category) {
    throw new McpToolError(`Expense category not found: ${input.categoryName}`);
  }

  await db
    .update(finCategories)
    .set({ monthlyBudgetCents: input.monthlyBudget })
    .where(eq(finCategories.id, category.id));

  return {
    categoryName: category.name,
    monthlyBudget: moneyPayload(input.monthlyBudget),
  };
}

export async function finListCategories(input: FinListCategoriesInput) {
  const conditions = [];
  if (!input.includeArchived) {
    conditions.push(eq(finCategories.archived, false));
  }
  if (input.kind === "income" || input.kind === "expense") {
    conditions.push(eq(finCategories.kind, input.kind));
  }

  const rows = await db
    .select({
      id: finCategories.id,
      name: finCategories.name,
      kind: finCategories.kind,
      costType: finCategories.costType,
      monthlyBudgetCents: finCategories.monthlyBudgetCents,
      archived: finCategories.archived,
    })
    .from(finCategories)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(asc(finCategories.kind), asc(finCategories.name));

  return {
    categories: rows.map((row) => ({
      id: row.id,
      name: row.name,
      kind: row.kind,
      costType: row.costType,
      archived: row.archived,
      monthlyBudget:
        row.monthlyBudgetCents != null
          ? moneyPayload(row.monthlyBudgetCents)
          : null,
    })),
  };
}

export async function finAddCategory(input: FinAddCategoryInput) {
  if (input.kind === "income" && input.costType) {
    throw new McpToolError("costType is only for expense categories");
  }
  if (
    input.kind === "expense" &&
    input.costType != null &&
    input.costType !== "fixed" &&
    input.costType !== "variable"
  ) {
    throw new McpToolError("costType must be fixed or variable");
  }

  const [existing] = await db
    .select({ id: finCategories.id })
    .from(finCategories)
    .where(
      and(
        ilike(finCategories.name, input.name),
        eq(finCategories.kind, input.kind),
      ),
    )
    .limit(1);
  if (existing) {
    throw new McpToolError(
      `Category "${input.name}" already exists for kind ${input.kind}`,
    );
  }

  const [inserted] = await db
    .insert(finCategories)
    .values({
      name: input.name,
      kind: input.kind,
      costType: input.kind === "expense" ? (input.costType ?? null) : null,
      monthlyBudgetCents:
        input.kind === "expense" ? (input.monthlyBudget ?? null) : null,
      archived: false,
    })
    .returning({
      id: finCategories.id,
      name: finCategories.name,
      kind: finCategories.kind,
      costType: finCategories.costType,
      monthlyBudgetCents: finCategories.monthlyBudgetCents,
    });

  return {
    id: inserted.id,
    name: inserted.name,
    kind: inserted.kind,
    costType: inserted.costType,
    monthlyBudget:
      inserted.monthlyBudgetCents != null
        ? moneyPayload(inserted.monthlyBudgetCents)
        : null,
  };
}

export async function finAddRecurring(input: FinAddRecurringInput) {
  const kind = input.type === "income" ? "income" : "expense";
  let categoryId: number | null = null;
  if (input.categoryName) {
    const [category] = await db
      .select({ id: finCategories.id })
      .from(finCategories)
      .where(
        and(
          ilike(finCategories.name, input.categoryName),
          eq(finCategories.kind, kind),
          eq(finCategories.archived, false),
        ),
      )
      .limit(1);
    if (!category) {
      throw new McpToolError(
        `Category "${input.categoryName}" not found for kind ${kind}`,
      );
    }
    categoryId = category.id;
  }

  const [checking] = await db
    .select({ id: finAccounts.id })
    .from(finAccounts)
    .where(
      and(eq(finAccounts.type, "checking"), eq(finAccounts.archived, false)),
    )
    .orderBy(asc(finAccounts.id))
    .limit(1);

  const [inserted] = await db
    .insert(finRecurring)
    .values({
      name: input.name,
      type: input.type,
      kind,
      amountCents: input.amount,
      currency: input.currency,
      cycle: input.cycle,
      nextDate: input.nextDate,
      categoryId,
      accountId: checking?.id ?? null,
      active: true,
    })
    .returning({ id: finRecurring.id });

  return {
    id: inserted.id,
    name: input.name,
    type: input.type,
    cycle: input.cycle,
    nextDate: input.nextDate,
    amount: moneyPayload(input.amount, input.currency),
    categoryName: input.categoryName ?? null,
  };
}

export async function finAddLoan(input: FinAddLoanInput) {
  const settings = await getOrCreateFinSettings();
  const rate = fxRateToUsd(input.currency, settings.rates);

  const [inserted] = await db
    .insert(finLoans)
    .values({
      name: input.name,
      lender: input.lender,
      direction: "i_owe",
      principalCents: input.principal,
      currency: input.currency,
      fxRateToUsd: String(rate),
      startDate: input.startDate ?? null,
      plannedMonthlyPaymentCents: input.plannedMonthlyPayment ?? null,
      dueDay: input.dueDay ?? null,
      interestRatePct:
        input.interestRatePct != null ? String(input.interestRatePct) : null,
      active: true,
    })
    .returning({ id: finLoans.id });

  return {
    id: inserted.id,
    name: input.name,
    lender: input.lender,
    principal: moneyPayload(input.principal, input.currency),
    startDate: input.startDate ?? null,
    plannedMonthlyPayment:
      input.plannedMonthlyPayment != null
        ? moneyPayload(input.plannedMonthlyPayment, input.currency)
        : null,
    dueDay: input.dueDay ?? null,
  };
}

export async function finMonthPlan(input: FinMonthPlanInput) {
  const plan = await getMonthPlan(input.month);
  return {
    month: plan.month,
    income: moneyPayload(plan.incomeUsdCents),
    totals: {
      expected: moneyPayload(plan.totals.expectedUsdCents),
      paidOrSpent: moneyPayload(plan.totals.paidOrSpentUsdCents),
      remaining: moneyPayload(plan.totals.remainingUsdCents),
      cash: moneyPayload(plan.totals.cashUsdCents),
      incomeStillExpected: moneyPayload(plan.totals.incomeStillExpectedUsdCents),
      stillDue: moneyPayload(plan.totals.stillDueUsdCents),
      cashLeftAfterPlan: moneyPayload(plan.totals.cashLeftAfterPlanUsdCents),
    },
    bills: plan.bills.map((row) => ({
      id: row.id,
      name: row.name,
      dueDate: row.dueDate,
      status: row.status,
      paidDate: row.paidDate,
      amount: moneyPayload(row.amountCents, row.currency),
      amountUsd: moneyPayload(row.amountUsdCents),
    })),
    cards: plan.cards.map((row) => ({
      id: row.id,
      name: row.name,
      last4: row.last4,
      dueDate: row.dueDate,
      status: row.status,
      paymentDue: moneyPayload(row.amountCents, row.currency),
      balanceOwed: moneyPayload(row.balanceOwedCents, row.currency),
      amountUsd: moneyPayload(row.amountUsdCents),
    })),
    loans: plan.loans.map((row) => ({
      id: row.id,
      name: row.name,
      dueDate: row.dueDate,
      status: row.status,
      plannedPayment: moneyPayload(row.amountCents, row.currency),
      amountUsd: moneyPayload(row.amountUsdCents),
    })),
    budgets: plan.budgets.map((row) => ({
      categoryId: row.categoryId,
      name: row.name,
      budget: moneyPayload(row.budgetUsdCents),
      spent: moneyPayload(row.spentUsdCents),
      left: moneyPayload(row.leftUsdCents),
      percent: row.percent,
    })),
  };
}

export async function finMarkBillPaid(input: FinMarkBillPaidInput) {
  const result = await markBillPaid({
    id: input.id,
    name: input.name,
    date: input.date,
    accountName: input.accountName,
  });
  if (!result.ok) throw new McpToolError(result.error);
  return {
    id: result.id,
    name: result.name,
    date: result.date,
    nextDate: result.nextDate,
    transactionId: result.transactionId,
    accountName: result.accountName,
    alerts: result.alerts,
  };
}

export async function finListCards() {
  const data = await listCreditCards();
  return {
    totalUtilizationPercent: data.totalUtilizationPercent,
    totalBalanceOwed: moneyPayload(data.totalBalanceOwedCents),
    totalLimit: moneyPayload(data.totalLimitCents),
    totalAvailable: moneyPayload(data.totalAvailableCents),
    cards: data.cards.map((card) => ({
      id: card.id,
      name: card.name,
      last4: card.last4,
      currency: card.currency,
      balanceOwed: moneyPayload(card.balanceOwedCents, card.currency),
      creditLimit:
        card.creditLimitCents != null
          ? moneyPayload(card.creditLimitCents, card.currency)
          : null,
      available:
        card.availableCents != null
          ? moneyPayload(card.availableCents, card.currency)
          : null,
      utilizationPercent: card.utilizationPercent,
      statementDay: card.statementDay,
      dueDay: card.dueDay,
      nextDueDate: card.nextDueDate,
      nextPaymentDueDate: card.nextPaymentDueDate,
      noPaymentDueThisMonth: card.noPaymentDueThisMonth,
      aprPct: card.aprPct != null ? Number(card.aprPct) : null,
      minPayment:
        card.minPaymentCents != null
          ? moneyPayload(card.minPaymentCents, card.currency)
          : null,
      plannedPayment: moneyPayload(
        card.effectivePlannedPaymentCents,
        card.currency,
      ),
      paymentDue: moneyPayload(card.paymentDueCents, card.currency),
      installments: card.installments.map((inst) => ({
        id: inst.id,
        name: inst.name,
        monthly: moneyPayload(inst.monthlyCents, card.currency),
        monthsLeft: inst.monthsLeft,
        startDate: inst.startDate,
      })),
    })),
  };
}

export async function finAddCard(input: FinAddCardInput) {
  const [existing] = await db
    .select({ id: finAccounts.id })
    .from(finAccounts)
    .where(
      and(
        ilike(finAccounts.name, input.name),
        eq(finAccounts.type, "credit_card"),
      ),
    )
    .limit(1);
  if (existing) {
    throw new McpToolError(`Credit card "${input.name}" already exists`);
  }

  const [inserted] = await db
    .insert(finAccounts)
    .values({
      name: input.name,
      type: "credit_card",
      currency: input.currency,
      openingBalanceCents: input.openingBalance ? -input.openingBalance : 0,
      archived: false,
      creditLimitCents: input.creditLimit ?? null,
      statementDay: input.statementDay ?? null,
      dueDay: input.dueDay ?? null,
      aprPct: input.aprPct != null ? String(input.aprPct) : null,
      minPaymentCents: input.minPayment ?? null,
      plannedPaymentCents: input.plannedPayment ?? null,
      nextPaymentDueDate: input.nextPaymentDueDate ?? null,
      last4: input.last4 ?? null,
    })
    .returning({ id: finAccounts.id, name: finAccounts.name });

  return {
    id: inserted.id,
    name: inserted.name,
    type: "credit_card",
    creditLimit:
      input.creditLimit != null
        ? moneyPayload(input.creditLimit, input.currency)
        : null,
    dueDay: input.dueDay ?? null,
    plannedPayment:
      input.plannedPayment != null
        ? moneyPayload(input.plannedPayment, input.currency)
        : null,
    nextPaymentDueDate: input.nextPaymentDueDate ?? null,
    last4: input.last4 ?? null,
  };
}

export async function finUpdateCard(input: FinUpdateCardInput) {
  const [card] = await db
    .select()
    .from(finAccounts)
    .where(
      and(
        ilike(finAccounts.name, input.name),
        eq(finAccounts.type, "credit_card"),
        eq(finAccounts.archived, false),
      ),
    )
    .limit(1);
  if (!card) {
    throw new McpToolError(`Credit card "${input.name}" not found`);
  }

  const patch: Partial<typeof finAccounts.$inferInsert> = {};
  if (input.newName) patch.name = input.newName;
  if (input.creditLimit !== undefined) patch.creditLimitCents = input.creditLimit;
  if (input.statementDay !== undefined) patch.statementDay = input.statementDay;
  if (input.dueDay !== undefined) patch.dueDay = input.dueDay;
  if (input.aprPct !== undefined) {
    patch.aprPct = input.aprPct != null ? String(input.aprPct) : null;
  }
  if (input.minPayment !== undefined) patch.minPaymentCents = input.minPayment;
  if (input.plannedPayment !== undefined) {
    patch.plannedPaymentCents = input.plannedPayment;
  }
  if (input.nextPaymentDueDate !== undefined) {
    patch.nextPaymentDueDate = input.nextPaymentDueDate;
  }
  if (input.last4 !== undefined) patch.last4 = input.last4;
  if (input.openingBalance !== undefined) {
    patch.openingBalanceCents = input.openingBalance
      ? -input.openingBalance
      : 0;
  }

  if (Object.keys(patch).length === 0) {
    throw new McpToolError("No fields to update");
  }

  const [updated] = await db
    .update(finAccounts)
    .set(patch)
    .where(eq(finAccounts.id, card.id))
    .returning({
      id: finAccounts.id,
      name: finAccounts.name,
      creditLimitCents: finAccounts.creditLimitCents,
      dueDay: finAccounts.dueDay,
      plannedPaymentCents: finAccounts.plannedPaymentCents,
      nextPaymentDueDate: finAccounts.nextPaymentDueDate,
      minPaymentCents: finAccounts.minPaymentCents,
      aprPct: finAccounts.aprPct,
      openingBalanceCents: finAccounts.openingBalanceCents,
      last4: finAccounts.last4,
    });

  return {
    id: updated.id,
    name: updated.name,
    updatedFields: Object.keys(patch),
    minPayment:
      updated.minPaymentCents != null
        ? moneyPayload(updated.minPaymentCents)
        : null,
    aprPct: updated.aprPct != null ? Number(updated.aprPct) : null,
    openingBalanceOwed: moneyPayload(
      Math.max(0, -updated.openingBalanceCents),
    ),
    creditLimit:
      updated.creditLimitCents != null
        ? moneyPayload(updated.creditLimitCents)
        : null,
    dueDay: updated.dueDay,
    plannedPayment:
      updated.plannedPaymentCents != null
        ? moneyPayload(updated.plannedPaymentCents)
        : null,
    nextPaymentDueDate: updated.nextPaymentDueDate,
    last4: updated.last4,
  };
}

export async function finAddCardInstallment(
  input: FinAddCardInstallmentInput,
) {
  const [card] = await db
    .select()
    .from(finAccounts)
    .where(
      and(
        ilike(finAccounts.name, input.cardName),
        eq(finAccounts.type, "credit_card"),
        eq(finAccounts.archived, false),
      ),
    )
    .limit(1);
  if (!card) {
    throw new McpToolError(`Credit card "${input.cardName}" not found`);
  }

  const startDate = input.startDate ?? todayStr();
  const [inserted] = await db
    .insert(finCardInstallments)
    .values({
      cardId: card.id,
      name: input.name,
      monthlyCents: input.monthlyAmount,
      monthsLeft: input.monthsLeft,
      startDate,
      archived: false,
    })
    .returning({
      id: finCardInstallments.id,
      name: finCardInstallments.name,
      monthlyCents: finCardInstallments.monthlyCents,
      monthsLeft: finCardInstallments.monthsLeft,
      startDate: finCardInstallments.startDate,
    });

  return {
    id: inserted.id,
    cardId: card.id,
    cardName: card.name,
    name: inserted.name,
    monthly: moneyPayload(inserted.monthlyCents, card.currency),
    monthsLeft: inserted.monthsLeft,
    startDate: inserted.startDate,
  };
}

export function isMcpFinanceEnabled(): boolean {
  return process.env.MCP_FINANCE_ENABLED?.trim() === "true";
}

export async function finUpdateLoan(input: FinUpdateLoanInput) {
  const [loan] = await db
    .select()
    .from(finLoans)
    .where(ilike(finLoans.name, input.name))
    .limit(1);
  if (!loan) throw new McpToolError(`Loan not found: ${input.name}`);

  const patch: Partial<typeof finLoans.$inferInsert> = {};
  if (input.newName) patch.name = input.newName;
  if (input.lender !== undefined) patch.lender = input.lender;
  if (input.plannedMonthlyPayment !== undefined) {
    patch.plannedMonthlyPaymentCents = input.plannedMonthlyPayment;
  }
  if (input.dueDay !== undefined) patch.dueDay = input.dueDay;
  if (input.interestRatePct !== undefined) {
    patch.interestRatePct =
      input.interestRatePct != null ? String(input.interestRatePct) : null;
  }
  if (input.notes !== undefined) patch.notes = input.notes;
  if (input.active !== undefined) patch.active = input.active;

  if (Object.keys(patch).length === 0) {
    throw new McpToolError("No fields to update");
  }

  const [updated] = await db
    .update(finLoans)
    .set(patch)
    .where(eq(finLoans.id, loan.id))
    .returning();

  return {
    id: updated.id,
    name: updated.name,
    updatedFields: Object.keys(patch),
    lender: updated.lender,
    plannedMonthlyPayment:
      updated.plannedMonthlyPaymentCents != null
        ? moneyPayload(updated.plannedMonthlyPaymentCents, updated.currency)
        : null,
    dueDay: updated.dueDay,
    interestRatePct:
      updated.interestRatePct != null ? Number(updated.interestRatePct) : null,
    active: updated.active,
  };
}

export async function finUpdateRecurring(input: FinUpdateRecurringInput) {
  if (input.id == null && !input.name) {
    throw new McpToolError("id or name is required");
  }
  const [item] = await db
    .select()
    .from(finRecurring)
    .where(
      input.id != null
        ? eq(finRecurring.id, input.id)
        : ilike(finRecurring.name, input.name!),
    )
    .limit(1);
  if (!item) {
    throw new McpToolError(
      `Recurring item not found: ${input.id ?? input.name}`,
    );
  }

  const patch: Partial<typeof finRecurring.$inferInsert> = {};
  if (input.newName) patch.name = input.newName;
  if (input.amount !== undefined) patch.amountCents = input.amount;
  if (input.cycle !== undefined) patch.cycle = input.cycle;
  if (input.nextDate !== undefined) {
    patch.nextDate = input.nextDate;
    patch.lastRemindedFor = null;
  }
  if (input.active !== undefined) patch.active = input.active;
  if (input.categoryName) {
    const [category] = await db
      .select({ id: finCategories.id })
      .from(finCategories)
      .where(
        and(
          ilike(finCategories.name, input.categoryName),
          eq(finCategories.kind, item.kind),
          eq(finCategories.archived, false),
        ),
      )
      .limit(1);
    if (!category) {
      throw new McpToolError(
        `Category "${input.categoryName}" not found for kind ${item.kind}`,
      );
    }
    patch.categoryId = category.id;
  }

  if (Object.keys(patch).length === 0) {
    throw new McpToolError("No fields to update");
  }

  const [updated] = await db
    .update(finRecurring)
    .set(patch)
    .where(eq(finRecurring.id, item.id))
    .returning();

  return {
    id: updated.id,
    name: updated.name,
    updatedFields: Object.keys(patch).filter((k) => k !== "lastRemindedFor"),
    type: updated.type,
    cycle: updated.cycle,
    nextDate: updated.nextDate,
    active: updated.active,
    amount: moneyPayload(updated.amountCents, updated.currency),
  };
}

export async function finSaveMonthPlan(input: FinSaveMonthPlanInput) {
  if (!isMonthKey(input.month)) {
    throw new McpToolError("month must be YYYY-MM");
  }
  const saved = await upsertSavedMonthPlan(input.month, input.content);
  return {
    month: saved.month,
    characters: saved.content.length,
    updatedAt: saved.updatedAt,
    viewAt: `/money/plan?month=${saved.month}`,
  };
}

export async function finGetSavedMonthPlan(input: FinGetSavedMonthPlanInput) {
  const month =
    input.month && isMonthKey(input.month) ? input.month : currentMonthKey();
  const saved = await getSavedMonthPlan(month);
  return {
    month,
    saved: saved != null,
    content: saved?.content ?? null,
    updatedAt: saved?.updatedAt ?? null,
  };
}
