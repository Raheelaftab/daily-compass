# Daily Compass v3 — Money (Personal Finance Module)

> For Cursor. Build in the sessions below, in order. After each session: run tests, run the app, commit, and stop and report.
> Follow the existing project conventions (Next.js 16 App Router, TypeScript, Tailwind + shadcn/ui, Drizzle + Neon, Zod, Server Actions for writes, date-fns with America/New_York, Monday-start weeks, `proxy.ts` auth, Recharts).
> Do not break v1/v2 features. Do not commit `.env*` files. Never log secrets or full financial rows.

---

## 0. Goals

A simple, fast personal money manager inside Daily Compass:

1. Log income and expenses in seconds (web + Telegram `/spent`).
2. See where money goes each month: fixed vs variable, by category, against budgets.
3. Never miss a subscription renewal or bill (Telegram reminder with a one-tap **Paid** button).
4. Track loans and repayments, with remaining balance and a projected payoff date.
5. Track savings goals.
6. Let Claude read the data (MCP) to suggest ways to save money.

Free only: manual entry + CSV import from bank statements. **No Plaid or paid bank sync.**

---

## 1. Money rules (apply everywhere)

- Store all amounts as **integer cents** (`bigint`/`integer`), never floats.
- Every money row has `currency` (`USD` | `AED` | `PKR`, default `USD`) and `amountUsdCents` (converted at entry time using `fxRateToUsd`, entered by user or defaulted from settings). All reports use `amountUsdCents`.
- Amounts are always **positive**; direction comes from `kind`.
- Dates are calendar dates (`YYYY-MM-DD`) in America/New_York.
- Do **not** store bank account numbers, card numbers or routing numbers. Account names only (e.g. "Chase checking", "Amex"). CSV import must drop any column that looks like an account number.
- Money formatting helper: `formatMoney(cents, currency)` → `$1,234.56`.

---

## 2. Database (Drizzle schema, new tables, prefix `fin_`)

```
fin_accounts
  id serial pk
  name text not null                 -- "Cash", "Checking", "Credit card", "Savings"
  type text not null                 -- cash | checking | savings | credit_card | other
  currency text not null default 'USD'
  openingBalanceCents bigint not null default 0
  archived boolean not null default false
  createdAt timestamptz default now()
  -- credit_card only (null otherwise); never store full PAN
  creditLimitCents bigint
  statementDay int                   -- 1–31
  dueDay int                         -- 1–31
  aprPct numeric(6,3)
  minPaymentCents bigint
  last4 text                         -- optional last 4 digits only
  lastDueRemindedFor date
  utilAlertActive boolean not null default false

fin_categories
  id serial pk
  name text not null
  kind text not null                 -- income | expense
  costType text                      -- fixed | variable   (expense only, null for income)
  monthlyBudgetCents bigint          -- nullable; expense only
  icon text                          -- optional lucide icon name
  archived boolean not null default false
  unique(name, kind)

fin_transactions
  id serial pk
  date date not null
  kind text not null                 -- income | expense | transfer | loan_payment | goal_contribution
  amountCents bigint not null        -- > 0
  currency text not null default 'USD'
  fxRateToUsd numeric(12,6) not null default 1
  amountUsdCents bigint not null
  accountId int references fin_accounts
  toAccountId int references fin_accounts      -- transfers only
  categoryId int references fin_categories     -- income/expense only
  recurringId int references fin_recurring
  loanId int references fin_loans
  goalId int references fin_goals
  note text
  source text not null default 'web' -- web | telegram | csv | mcp | recurring
  importHash text unique             -- csv dedupe (sha256 of date|amount|description|account)
  createdAt timestamptz default now()
  index(date), index(categoryId), index(kind)

fin_recurring                         -- subscriptions, fixed bills, regular income
  id serial pk
  name text not null                 -- "Netflix", "Rent", "Car insurance", "Pangea salary"
  type text not null                 -- subscription | bill | income
  kind text not null                 -- expense | income
  amountCents bigint not null
  currency text not null default 'USD'
  cycle text not null                -- weekly | monthly | quarterly | yearly
  nextDate date not null
  categoryId int references fin_categories
  accountId int references fin_accounts
  remindDaysBefore int not null default 3
  autoLog boolean not null default false  -- if true, log transaction automatically on nextDate
  active boolean not null default true
  lastRemindedFor date               -- prevents duplicate reminders for the same cycle
  notes text

fin_loans
  id serial pk
  name text not null                 -- "Dubai loan", "Car loan"
  lender text
  direction text not null default 'i_owe'   -- i_owe | owed_to_me
  principalCents bigint not null
  currency text not null default 'USD'
  fxRateToUsd numeric(12,6) not null default 1
  startDate date
  interestRatePct numeric(6,3)       -- optional, informal loans may be 0/null
  plannedMonthlyPaymentCents bigint  -- optional
  active boolean not null default true
  notes text

fin_goals
  id serial pk
  name text not null                 -- "Emergency fund", "Food trailer", "Trip to Pakistan"
  targetCents bigint not null
  currency text not null default 'USD'
  targetDate date
  active boolean not null default true

fin_settings (single row)
  id int pk default 1
  defaultCurrency text default 'USD'
  aedToUsd numeric(12,6) default 0.272294
  pkrToUsd numeric(12,6) default 0.0036
  monthStartDay int default 1
```

Derived values (compute in queries, do not store):
- Account balance = opening + income − expense ± transfers − loan payments − goal contributions (per account).
- Loan remaining = principal − sum(loan_payment for loan). Converted to USD for totals.
- Loan projected payoff = remaining ÷ average monthly payment over the last 3 months (fallback: plannedMonthlyPayment). Show "—" if no payments yet.
- Goal progress = sum(goal_contribution for goal) ÷ target.

### Seed (only if tables empty)
- Accounts: Cash, Checking, Credit card, Savings.
- Income categories: Salary, Pangea, Rinoviy, Other income.
- Expense categories (fixed): Rent, Internet, Mobile, University fee, Car payment, Car insurance, Subscriptions, Loan repayment, Family support (sent home).
- Expense categories (variable): Utilities, Groceries, Eating out, Gas, Transport, Shopping, Health, Entertainment, Travel, Gifts, Pocket money, Other.
- No budgets, loans, goals or transactions seeded. The user enters real numbers in the UI.

Generate the migration with drizzle-kit and apply it.

---

## 3. Pages (new top-level nav item **Money**, mobile-first)

### `/money` — dashboard
- Month picker (default current month).
- KPI row: **Income**, **Spent**, **Net (saved)**, **Savings rate %**.
- Donut or bar: spending by category; each category shows spent vs budget with a progress bar (green < 80%, amber 80–100%, red > 100%).
- Fixed vs variable split for the month.
- **Upcoming 14 days**: recurring items due, with "Mark paid" button.
- **Loans** card: each loan's remaining, % paid, projected payoff month.
- **Goals** card: progress bars.
- 6-month trend line: income vs spending.
- Floating "+ Add" button opening the quick-add sheet.

### Quick-add sheet (used everywhere)
Fields: amount, kind (expense default / income), category (recent first), account, date (today), note, currency (collapsed, default USD). Submit in ≤ 3 taps on mobile.

### `/money/transactions`
Table/list with filters (month, kind, category, account, search note). Edit and delete (with confirm). Totals for current filter.

### `/money/recurring`
List of subscriptions/bills/income with next date, amount, cycle, monthly-equivalent cost. Add/edit/pause. Top shows **total monthly subscriptions** and **total monthly fixed bills**.

### `/money/loans`
List + detail page: payments history, remaining, add payment (creates `loan_payment` transaction).

### `/money/goals`
List + add contribution (creates `goal_contribution` transaction).

### `/money/settings`
Accounts, categories (with budget and fixed/variable), exchange rates, CSV import.

---

## 4. Recurring logic

- When a recurring item is marked paid (web, Telegram, or MCP `fin_mark_bill_paid`), create the expense (source `recurring`, `recurringId`, bill category, bill account or the checking account) and advance `nextDate` by one cycle (use date-fns; monthly on 31st clamps to month end). Optional payment date. Undo deletes that transaction and, when `nextDate` is later than the occurrence, sets `nextDate` back to the occurrence.
- Month plan: list cycle dates in the month that are on or after `nextDate`. A date before `nextDate` is listed only when a transaction in that month pays it (`recurringId`, or same category and same amount). Do not show an unpaid occurrence before `nextDate`. Paid/Spent = paid bills + card transfers + loan payments recorded that month + budget-category spending, excluding a bill payment from budget spend so it is not counted twice.
- `autoLog = true` items: the daily cron logs them on their `nextDate` automatically and advances.
- Skip: advance `nextDate` without a transaction.

---

## 5. Telegram (extend existing bot; owner chat only)

Commands:
- `/spent <amount> <category words> [note...]` — e.g. `/spent 25 groceries costco`. Fuzzy-match category by name prefix/contains (case-insensitive). If no match → reply with inline buttons of top 6 expense categories. Default account = first checking account (setting later).
- `/earned <amount> <category words> [note]` — income.
- `/money` — this month: income, spent, net, top 3 categories, any budgets over 80%.
- `/bills` — recurring items due in the next 7 days.
- Amount parsing accepts `25`, `25.50`, `$25`, `25aed`, `5000pkr` (currency suffix).

Reminders (add to the **existing daily morning digest cron**, do not add a new Vercel cron):
- For each active recurring item where `nextDate − today ≤ remindDaysBefore` and `lastRemindedFor != nextDate`: send "🔔 Netflix $15.49 renews on Wed Dec 3" with buttons **✅ Paid** / **⏭ Skip** / **Later**. Set `lastRemindedFor = nextDate`.
- On the due date itself, remind again if still unpaid.
- Morning digest gets one extra line: "💸 Yesterday: spent $X · Month: $Y of $Z budget".
- Callback data must be validated (owner chat, existing recurring id).

---

## 6. CSV

Import (`/money/settings` → Import):
1. Upload CSV (≤ 2 MB), parse client-side preview (papaparse).
2. Map columns: date, description, amount (or separate debit/credit), optional category. Remember mapping per account in localStorage.
3. Negative/debit = expense, positive/credit = income (toggle to invert for credit cards).
4. Auto-categorize by simple keyword rules (e.g. "COSTCO|WALMART|GIANT" → Groceries, "SHELL|EXXON|BP" → Gas, "NETFLIX|SPOTIFY|APPLE.COM" → Subscriptions). Rules stored in a `fin_category_rules` table (pattern, categoryId) editable in settings.
5. Preview table with category dropdowns, duplicates (same `importHash`) shown greyed and skipped.
6. Confirm → insert in one transaction. Report "Imported N, skipped M duplicates".

Export: transactions CSV for a month/range. Also include a **Money** section in the existing monthly report.

---

## 7. MCP tools (add to `/api/mcp`, same Bearer auth, stateless JSON)

Gate all finance tools behind env `MCP_FINANCE_ENABLED=true` (if false, tools are not registered).

- `fin_month_summary({ month?: "YYYY-MM" })` → income, spent, net, savings rate, by category (spent, budget), fixed vs variable, vs previous month.
- `fin_list_transactions({ from?, to?, categoryName?, kind?, limit? ≤ 200 })`
- `fin_add_transaction({ date?, kind, amount, currency?, categoryName, accountName?, note? })` — source `mcp`.
- `fin_list_recurring({ activeOnly? })` with monthly-equivalent cost.
- `fin_list_loans()` with remaining, paid %, projected payoff.
- `fin_add_loan_payment({ loanName, amount, date?, note? })`
- `fin_list_goals()` with progress.
- `fin_set_budget({ categoryName, monthlyBudget })`
- `fin_list_categories({ kind?, includeArchived? })`
- `fin_add_category({ name, kind, costType? })`
- `fin_add_recurring({ name, type, amount, cycle, nextDate, categoryName, accountName? })`
- `fin_add_loan({ name, lender, principal, currency, startDate, plannedMonthlyPayment })`
- `fin_list_cards()`
- `fin_add_card({ name, creditLimit?, statementDay?, dueDay?, aprPct?, minPayment?, last4?, currency? })`
- `fin_update_card({ name, newName?, creditLimit?, statementDay?, dueDay?, aprPct?, minPayment?, last4? })`
- `fin_month_plan({ month? })` → bills, card minimums, loan payments, budgets, expected vs paid totals
- `fin_mark_bill_paid({ id? | name?, date?, accountName? })` — same mark-paid path as the plan button. No delete tools.
- `fin_update_loan({ name, newName?, lender?, plannedMonthlyPayment?, dueDay?, interestRatePct?, notes?, active? })`
- `fin_update_recurring({ id? | name?, newName?, amount?, cycle?, nextDate?, categoryName?, active? })`
- `fin_save_month_plan({ month, content })` / `fin_get_saved_month_plan({ month? })` — written plan shown on `/money/plan`

No delete tools. Validate with Zod. Return amounts as both cents and formatted strings.

---

## 8. Sessions for Cursor

**Session 1 — Schema & seed**
Tables, migration, seed, `formatMoney`, fx conversion helper, derived-value query helpers (account balance, loan remaining/payoff, goal progress). Unit tests for money helpers and payoff projection.

**Session 2 — Transactions + quick add**
`/money/transactions`, quick-add sheet, Server Actions with Zod, edit/delete. Nav item. Tests for actions.

**Session 3 — Recurring, loans, goals**
Pages from §3, recurring logic from §4 (mark paid / skip / advance date, month-end clamp). Tests for date advancing.

**Session 4 — Money dashboard**
`/money` with all cards and charts, month picker. Mobile check at 375 px.

**Session 5 — Telegram + reminders**
Commands from §5, reminder logic inside the existing morning cron, callback buttons. Tests for amount/currency parsing and category fuzzy match.

**Session 6 — CSV import/export + monthly report**
§6 including category rules table and dedupe. Tests for hash/dedupe and debit/credit mapping.

**Session 7 — MCP finance tools**
§7 behind `MCP_FINANCE_ENABLED`. Tests for each tool's validation. Update README with new env var.

**Session 8 — Budget alerts + fixed bills**
- [x] Migration: rename "Phone & internet" → "Internet"; add Mobile (fixed), University fee (fixed), Pocket money (variable); `fin_budget_alerts` (once per category/month/threshold).
- [x] After expense add (web / Telegram / MCP; CSV one summary): 80% and 100% Telegram alerts + web toasts.
- [x] Dashboard "Left to spend" card + non-fixed total; Telegram `/budget`; morning digest ≥ 80%.
- [x] MCP: `fin_list_categories`, `fin_add_category`, `fin_add_recurring`, `fin_add_loan` (no deletes).
- [x] Tests, lint, build, commit, push to `master` (no force).

**Session 8b — Settings fixes**
- [x] Global Select labels via required `items` + `selectItems` / `selectIdItems` helpers.
- [x] `/money/settings`: category CRUD (edit/archive) + category rule add/edit/delete.
- [x] Transport category + Eating out/Transport CSV rules; Utilities → variable; CSV account labels.
- [x] Confirmed Session 8 MCP tools in production `tools/list`.

**Session 9 — Credit cards**
- [x] Credit-card fields on `fin_accounts`; Cards card on `/money` (balance/limit/available/util %).
- [x] Pay card = transfer (not expense); Telegram due-3-day + 30% util alerts in morning cron.
- [x] MCP: `fin_list_cards`, `fin_add_card`, `fin_update_card` (no deletes).

**Session 9b — Cards page**
- [x] `/money/cards` tiles + detail (charges, payments, installments CRUD); Money sub-nav Cards.
- [x] `planned_payment_cents` + `fin_card_installments`; plan one row/card (planned + installments).
- [x] Dashboard Cards summary (balance/limit/util) → `/money/cards`.
- [x] MCP: plannedPayment on add/update; `fin_add_card_installment` (no deletes).

**Session 10 — Monthly plan**
- [x] `/money/plan` + dashboard summary: bills / card mins / loans / budgets with paid·due·overdue.
- [x] Totals: expected, paid/spent, remaining, income − expected; Telegram `/plan`; MCP `fin_month_plan`.

**Session 10b — Plan follow-ups**
- [x] MCP `fin_update_card` is a true patch (omitted fields unchanged; null clears) + `openingBalance` (owed before tracking; never counts as spending).
- [x] Pay-in-full cards (no planned/min payment and no installments) use the live balance as payment due (plan + Cards).
- [x] `fin_loans.due_day` (web form + MCP); plan uses it instead of month end.
- [x] MCP: `fin_update_loan`, `fin_update_recurring` (pause/re-date/amount), `fin_save_month_plan`, `fin_get_saved_month_plan`.
- [x] `fin_month_plans` table; written plan (markdown) shown on `/money/plan` as "Plan to follow".

**Session 10c — Paid bills stay on the plan**
- [x] Mark paid writes `recurringId` (category + checking account) and advances `nextDate`. Undo removes that payment and restores `nextDate`.
- [x] Month plan keeps a paid occurrence after `nextDate` moves on (recurringId, else category + amount). Unpaid dates before `nextDate` stay hidden.
- [x] Paid/Spent includes paid bills, card transfers, loan payments, and budget spending, without counting a bill payment twice.
- [x] MCP `fin_mark_bill_paid` (no deletes).

After Session 7: full test run, build, commit, push to `master` (no force push).
