import type { McpServer } from "@modelcontextprotocol/server";

import {
  finAddCardInstallmentSchema,
  finAddCardSchema,
  finAddCategorySchema,
  finAddLoanPaymentSchema,
  finAddLoanSchema,
  finAddRecurringSchema,
  finAddTransactionSchema,
  finGetSavedMonthPlanSchema,
  finSaveMonthPlanSchema,
  finUpdateLoanSchema,
  finUpdateRecurringSchema,
  finListCardsSchema,
  finListCategoriesSchema,
  finListGoalsSchema,
  finListLoansSchema,
  finListRecurringSchema,
  finListTransactionsSchema,
  finMarkBillPaidSchema,
  finMonthPlanSchema,
  finMonthSummarySchema,
  finSetBudgetSchema,
  finUpdateCardSchema,
} from "./finance-schemas";
import * as financeService from "./finance-service";
import { isMcpFinanceEnabled } from "./finance-service";
import {
  addNoteMcpSchema,
  createAreaMcpSchema,
  createTaskMcpSchema,
  getAreaContextMcpSchema,
  getWeekSummarySchema,
  listAreasSchema,
  listNotesMcpSchema,
  listTasksSchema,
  logTimeMcpSchema,
  setTop3Schema,
  startTimerMcpSchema,
  stopTimerMcpSchema,
  updateAreaMcpSchema,
  updateNoteMcpSchema,
  updateTaskMcpSchema,
} from "./schemas";
import * as service from "./service";
import { McpToolError } from "./service";

function jsonResult(data: unknown) {
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(data, null, 2),
      },
    ],
  };
}

function errorResult(message: string) {
  return {
    isError: true as const,
    content: [{ type: "text" as const, text: message }],
  };
}

async function runTool<T>(fn: () => Promise<T>) {
  try {
    return jsonResult(await fn());
  } catch (error) {
    if (error instanceof McpToolError) {
      return errorResult(error.message);
    }
    const message =
      error instanceof Error ? error.message : "Unexpected MCP tool error";
    return errorResult(message);
  }
}

/** Register Daily Compass tools on an MCP server instance. */
export function registerDailyCompassTools(server: McpServer): void {
  server.registerTool(
    "list_areas",
    {
      title: "List areas",
      description:
        "List active life areas with id, name, slug, and weekly hour target. Use before create_task or log_time when you need a valid area slug.",
      inputSchema: listAreasSchema,
    },
    async () => runTool(() => service.listAreas()),
  );

  server.registerTool(
    "list_tasks",
    {
      title: "List tasks",
      description:
        "List tasks (max 50). Defaults to open tasks (todo + in_progress). Filter by area slug, status (open/done/all), or dueBefore (YYYY-MM-DD).",
      inputSchema: listTasksSchema,
    },
    async (args) => runTool(() => service.listTasks(args)),
  );

  server.registerTool(
    "create_task",
    {
      title: "Create task",
      description:
        "Create a task. Requires title and area slug (from list_areas). Optional priority (high/medium/low), dueDate (YYYY-MM-DD), notes, and recurrence (null | daily | weekdays | weekly:MON,WED | monthly:15).",
      inputSchema: createTaskMcpSchema,
    },
    async (args) => runTool(() => service.createTask(args)),
  );

  server.registerTool(
    "update_task",
    {
      title: "Update task",
      description:
        "Update a task by id. Pass any of title, priority, dueDate (null to clear), status (todo/in_progress/done), notes, or recurrence (null to clear; daily | weekdays | weekly:MON,WED | monthly:15). Marking done spawns the next recurring instance. Recurrence edits affect this task only. At least one field required.",
      inputSchema: updateTaskMcpSchema,
    },
    async (args) => runTool(() => service.updateTask(args)),
  );

  server.registerTool(
    "set_top3",
    {
      title: "Set Top 3",
      description:
        "Mark a task as one of the day's Top 3 focus items. Pass taskId and optional date (YYYY-MM-DD, defaults to today America/New_York). Enforces a maximum of 3 Top 3 tasks per day.",
      inputSchema: setTop3Schema,
    },
    async (args) => runTool(() => service.setTop3(args)),
  );

  server.registerTool(
    "log_time",
    {
      title: "Log time",
      description:
        "Log time against an area. Requires areaSlug and minutes (1–720). Optional note, date (YYYY-MM-DD, defaults to today America/New_York), and taskId.",
      inputSchema: logTimeMcpSchema,
    },
    async (args) => runTool(() => service.logTime(args)),
  );

  server.registerTool(
    "get_week_summary",
    {
      title: "Week summary",
      description:
        "Hours by area vs weekly target, plus tasks completed/open/overdue for a week. Optional weekStart (any YYYY-MM-DD in the week); defaults to the current America/New_York week (Monday start).",
      inputSchema: getWeekSummarySchema,
    },
    async (args) => runTool(() => service.getWeekSummary(args)),
  );

  server.registerTool(
    "create_area",
    {
      title: "Create area",
      description:
        "Create a new life area. Requires name (1–60 chars). Optional slug (lowercase a–z, 0–9, hyphens; auto-generated from name if omitted), color (purple|blue|teal|orange|red|green|yellow|gray), and weeklyTargetHours. No delete tools.",
      inputSchema: createAreaMcpSchema,
    },
    async (args) => runTool(() => service.createArea(args)),
  );

  server.registerTool(
    "update_area",
    {
      title: "Update area",
      description:
        "Update a life area by slug. Pass any of name, color, weeklyTargetHours (number of hours, or null to clear for log-only), or isActive. Use list_areas first to get slugs. At least one field besides slug is required.",
      inputSchema: updateAreaMcpSchema,
    },
    async (args) => runTool(() => service.updateArea(args)),
  );

  server.registerTool(
    "start_timer",
    {
      title: "Start timer",
      description:
        "Start a DB-backed timer for an area (areaSlug) and/or task (taskId). Only one timer runs at a time; starting a new one stops and logs the previous. Optional note.",
      inputSchema: startTimerMcpSchema,
    },
    async (args) => runTool(() => service.startTimer(args)),
  );

  server.registerTool(
    "stop_timer",
    {
      title: "Stop timer",
      description:
        "Stop the running timer, create a time_logs row (minutes rounded to nearest minute, min 1; log date = start date in America/New_York), and delete the timer. Optional minutes override (1–720) for long runs.",
      inputSchema: stopTimerMcpSchema,
    },
    async (args) => runTool(() => service.stopTimer(args)),
  );

  server.registerTool(
    "add_note",
    {
      title: "Add note",
      description:
        "Save a persistent note (decision, idea, follow_up, or context) optionally linked to an areaSlug (omit or null for general). Optional type (default context) and pinned (default false).",
      inputSchema: addNoteMcpSchema,
    },
    async (args) => runTool(() => service.addNote(args)),
  );

  server.registerTool(
    "list_notes",
    {
      title: "List notes",
      description:
        "List notes (pinned first, newest first, limit ≤ 100). Optional filters: areaSlug, type (decision|idea|follow_up|context), status (open|done), pinned (boolean), search (text in title or body), limit.",
      inputSchema: listNotesMcpSchema,
    },
    async (args) => runTool(() => service.listNotes(args)),
  );

  server.registerTool(
    "update_note",
    {
      title: "Update note",
      description:
        "Update a note by id. Pass any of title, body, type, status (open|done), pinned, or areaSlug (null to make general). At least one field required. No delete tool.",
      inputSchema: updateNoteMcpSchema,
    },
    async (args) => runTool(() => service.updateNote(args)),
  );

  server.registerTool(
    "get_area_context",
    {
      title: "Get area context",
      description:
        "Read area info, open tasks, pinned notes, and the last 15 notes for an areaSlug in one call. Use at the start of a chat to load context for an area.",
      inputSchema: getAreaContextMcpSchema,
    },
    async (args) => runTool(() => service.getAreaContext(args)),
  );

  if (isMcpFinanceEnabled()) {
    registerFinanceTools(server);
  }
}

function registerFinanceTools(server: McpServer): void {
  server.registerTool(
    "fin_month_summary",
    {
      title: "Finance month summary",
      description:
        "Income, spent, net, savings rate, category budgets, fixed vs variable, vs previous month. Optional month YYYY-MM.",
      inputSchema: finMonthSummarySchema,
    },
    async (args) => runTool(() => financeService.finMonthSummary(args)),
  );

  server.registerTool(
    "fin_list_transactions",
    {
      title: "List finance transactions",
      description:
        "List income/expense transactions. Optional from/to (YYYY-MM-DD), categoryName, kind, limit ≤ 200.",
      inputSchema: finListTransactionsSchema,
    },
    async (args) => runTool(() => financeService.finListTransactions(args)),
  );

  server.registerTool(
    "fin_add_transaction",
    {
      title: "Add finance transaction",
      description:
        "Add income or expense (source mcp). Requires kind, amount, categoryName. Optional date, currency, accountName, note, isOpeningBalance (true = starting balance entry: sets the balance but is left out of income/spending summaries, budgets, and plan totals).",
      inputSchema: finAddTransactionSchema,
    },
    async (args) => runTool(() => financeService.finAddTransaction(args)),
  );

  server.registerTool(
    "fin_list_recurring",
    {
      title: "List recurring items",
      description:
        "List subscriptions/bills/income with monthly-equivalent cost. Optional activeOnly (default true).",
      inputSchema: finListRecurringSchema,
    },
    async (args) => runTool(() => financeService.finListRecurring(args)),
  );

  server.registerTool(
    "fin_list_loans",
    {
      title: "List loans",
      description: "Active loans with remaining balance, paid %, projected payoff.",
      inputSchema: finListLoansSchema,
    },
    async () => runTool(() => financeService.finListLoans()),
  );

  server.registerTool(
    "fin_add_loan_payment",
    {
      title: "Add loan payment",
      description:
        "Record a loan_payment by loanName. Optional date and note. Uses first checking account.",
      inputSchema: finAddLoanPaymentSchema,
    },
    async (args) => runTool(() => financeService.finAddLoanPayment(args)),
  );

  server.registerTool(
    "fin_list_goals",
    {
      title: "List savings goals",
      description: "Active goals with contributed amount and progress percent.",
      inputSchema: finListGoalsSchema,
    },
    async () => runTool(() => financeService.finListGoals()),
  );

  server.registerTool(
    "fin_set_budget",
    {
      title: "Set category budget",
      description:
        "Set monthlyBudget (dollars) on an expense category by name. No delete tools.",
      inputSchema: finSetBudgetSchema,
    },
    async (args) => runTool(() => financeService.finSetBudget(args)),
  );

  server.registerTool(
    "fin_list_categories",
    {
      title: "List finance categories",
      description:
        "List categories with kind, costType, and budget. Optional kind and includeArchived.",
      inputSchema: finListCategoriesSchema,
    },
    async (args) => runTool(() => financeService.finListCategories(args)),
  );

  server.registerTool(
    "fin_add_category",
    {
      title: "Add finance category",
      description:
        "Create a category. Expense may include costType (fixed|variable) and monthlyBudget.",
      inputSchema: finAddCategorySchema,
    },
    async (args) => runTool(() => financeService.finAddCategory(args)),
  );

  server.registerTool(
    "fin_add_recurring",
    {
      title: "Add recurring item",
      description:
        "Create subscription/bill/income recurring item. Requires name, type, amount, cycle, nextDate. Optional categoryName.",
      inputSchema: finAddRecurringSchema,
    },
    async (args) => runTool(() => financeService.finAddRecurring(args)),
  );

  server.registerTool(
    "fin_add_loan",
    {
      title: "Add loan",
      description:
        "Create a loan. Requires name and principal. Optional lender, currency, startDate, plannedMonthlyPayment, dueDay (1–31), interestRatePct.",
      inputSchema: finAddLoanSchema,
    },
    async (args) => runTool(() => financeService.finAddLoan(args)),
  );

  server.registerTool(
    "fin_month_plan",
    {
      title: "Month plan (expected vs paid)",
      description:
        "Fixed bills, card payments (planned + installments; pay-in-full cards use live balance), loan payments, and budgets for a month with paid/due/overdue status (cards with no payment due that month show status none and are not counted). Optional month YYYY-MM.",
      inputSchema: finMonthPlanSchema,
    },
    async (args) => runTool(() => financeService.finMonthPlan(args)),
  );

  server.registerTool(
    "fin_mark_bill_paid",
    {
      title: "Mark bill paid",
      description:
        "Mark a recurring bill paid by id (preferred) or name. Creates the expense with recurringId set (bill category, checking account unless accountName is passed) and advances nextDate by one cycle. Optional date (YYYY-MM-DD). No deletes.",
      inputSchema: finMarkBillPaidSchema,
    },
    async (args) => runTool(() => financeService.finMarkBillPaid(args)),
  );

  server.registerTool(
    "fin_list_cards",
    {
      title: "List credit cards",
      description:
        "Credit cards with balance owed, limit, available credit, utilization %, planned payment, payment due, and installments.",
      inputSchema: finListCardsSchema,
    },
    async () => runTool(() => financeService.finListCards()),
  );

  server.registerTool(
    "fin_add_card",
    {
      title: "Add credit card",
      description:
        "Create a credit_card account. Optional creditLimit, statementDay, dueDay, aprPct, minPayment, plannedPayment (0 = nothing planned), nextPaymentDueDate (YYYY-MM-DD; a card is due only in that month), last4 (4 digits only), openingBalance (amount already owed; counts toward balance, never as spending).",
      inputSchema: finAddCardSchema,
    },
    async (args) => runTool(() => financeService.finAddCard(args)),
  );

  server.registerTool(
    "fin_update_card",
    {
      title: "Update credit card",
      description:
        "Update a credit card by name. Only fields you pass change; omitted fields are kept, null clears. Optional newName, creditLimit, statementDay, dueDay, aprPct, minPayment, plannedPayment (0 = nothing planned), nextPaymentDueDate (YYYY-MM-DD, null clears), last4, openingBalance (amount owed before tracking started).",
      inputSchema: finUpdateCardSchema,
    },
    async (args) => runTool(() => financeService.finUpdateCard(args)),
  );

  server.registerTool(
    "fin_add_card_installment",
    {
      title: "Add card installment",
      description:
        "Add an installment plan on a credit card (e.g. Laptop, $X/month, N months left). Lookup by cardName.",
      inputSchema: finAddCardInstallmentSchema,
    },
    async (args) =>
      runTool(() => financeService.finAddCardInstallment(args)),
  );

  server.registerTool(
    "fin_update_loan",
    {
      title: "Update loan",
      description:
        "Update a loan by name. Only fields you pass change. Optional newName, lender, plannedMonthlyPayment, dueDay (1–31), interestRatePct, notes, active.",
      inputSchema: finUpdateLoanSchema,
    },
    async (args) => runTool(() => financeService.finUpdateLoan(args)),
  );

  server.registerTool(
    "fin_update_recurring",
    {
      title: "Update recurring item",
      description:
        "Update a subscription/bill/income by id (preferred) or name. Only fields you pass change. Optional newName, amount, cycle, nextDate, categoryName, active (false pauses it). No deletes.",
      inputSchema: finUpdateRecurringSchema,
    },
    async (args) => runTool(() => financeService.finUpdateRecurring(args)),
  );

  server.registerTool(
    "fin_save_month_plan",
    {
      title: "Save written month plan",
      description:
        "Save (create or replace) the written money plan for a month as markdown; shown on /money/plan. Requires month YYYY-MM and content (≤ 20,000 chars). Supports #/## headings, - bullets, 1. lists, **bold**, and | tables |.",
      inputSchema: finSaveMonthPlanSchema,
    },
    async (args) => runTool(() => financeService.finSaveMonthPlan(args)),
  );

  server.registerTool(
    "fin_get_saved_month_plan",
    {
      title: "Get written month plan",
      description:
        "Read the saved written money plan for a month (default current month).",
      inputSchema: finGetSavedMonthPlanSchema,
    },
    async (args) => runTool(() => financeService.finGetSavedMonthPlan(args)),
  );
}
