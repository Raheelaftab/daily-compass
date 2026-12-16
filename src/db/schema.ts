import {
  bigint,
  boolean,
  date,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";

export const priorityEnum = pgEnum("priority", ["high", "medium", "low"]);
export const statusEnum = pgEnum("task_status", ["todo", "in_progress", "done"]);
export const noteTypeEnum = pgEnum("note_type", [
  "decision",
  "idea",
  "follow_up",
  "context",
]);
export const noteStatusEnum = pgEnum("note_status", ["open", "done"]);

export const areas = pgTable("areas", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 60 }).notNull(),
  slug: varchar("slug", { length: 60 }).notNull().unique(),
  color: varchar("color", { length: 20 }).notNull(),
  weeklyTargetMinutes: integer("weekly_target_minutes"),
  sortOrder: integer("sort_order").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
});

export const tasks = pgTable(
  "tasks",
  {
    id: serial("id").primaryKey(),
    areaId: integer("area_id")
      .notNull()
      .references(() => areas.id),
    title: varchar("title", { length: 200 }).notNull(),
    notes: text("notes"),
    priority: priorityEnum("priority").notNull().default("medium"),
    status: statusEnum("status").notNull().default("todo"),
    dueDate: date("due_date"),
    top3For: date("top3_for"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    /** null | "daily" | "weekdays" | "weekly:MON,WED" | "monthly:15" */
    recurrence: text("recurrence"),
    recurrenceParentId: integer("recurrence_parent_id"),
  },
  (t) => [
    index("tasks_status_due_idx").on(t.status, t.dueDate),
    index("tasks_top3_idx").on(t.top3For),
    index("tasks_recurrence_parent_idx").on(t.recurrenceParentId),
  ],
);

export const timeLogs = pgTable(
  "time_logs",
  {
    id: serial("id").primaryKey(),
    areaId: integer("area_id")
      .notNull()
      .references(() => areas.id),
    taskId: integer("task_id").references(() => tasks.id, {
      onDelete: "set null",
    }),
    logDate: date("log_date").notNull(),
    minutes: integer("minutes").notNull(),
    note: varchar("note", { length: 300 }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("time_logs_date_idx").on(t.logDate)],
);

export const habits = pgTable("habits", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 100 }).notNull(),
  areaId: integer("area_id").references(() => areas.id),
  isActive: boolean("is_active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const habitChecks = pgTable(
  "habit_checks",
  {
    id: serial("id").primaryKey(),
    habitId: integer("habit_id")
      .notNull()
      .references(() => habits.id, { onDelete: "cascade" }),
    checkDate: date("check_date").notNull(),
    done: boolean("done").notNull().default(true),
  },
  (t) => [
    uniqueIndex("habit_checks_unique").on(t.habitId, t.checkDate),
    index("habit_checks_date_idx").on(t.checkDate),
  ],
);

export const weeklyReviews = pgTable("weekly_reviews", {
  id: serial("id").primaryKey(),
  weekStart: date("week_start").notNull().unique(),
  wins: text("wins"),
  slipped: text("slipped"),
  nextTop3: text("next_top3"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/** Persistent notes (decisions, ideas, follow-ups, context) per area or general. */
export const notes = pgTable(
  "notes",
  {
    id: serial("id").primaryKey(),
    areaId: integer("area_id").references(() => areas.id, {
      onDelete: "set null",
    }),
    title: varchar("title", { length: 200 }).notNull(),
    body: text("body").notNull(),
    type: noteTypeEnum("type").notNull().default("context"),
    status: noteStatusEnum("status").notNull().default("open"),
    pinned: boolean("pinned").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("notes_area_created_idx").on(t.areaId, t.createdAt.desc())],
);

/** At most one running timer row (enforced in application logic). */
export const timers = pgTable("timers", {
  id: serial("id").primaryKey(),
  taskId: integer("task_id").references(() => tasks.id, {
    onDelete: "set null",
  }),
  areaId: integer("area_id")
    .notNull()
    .references(() => areas.id),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
  note: varchar("note", { length: 300 }),
});

/** Single-owner Telegram preferences (chat id set via /start pairing). */
export const telegramSettings = pgTable("telegram_settings", {
  id: serial("id").primaryKey(),
  chatId: varchar("chat_id", { length: 50 }),
  morningDigest: boolean("morning_digest").notNull().default(true),
  eveningNudge: boolean("evening_nudge").notNull().default(true),
});

export const prayerNameEnum = pgEnum("prayer_name", [
  "fajr",
  "dhuhr",
  "asr",
  "maghrib",
  "isha",
]);

export const prayerStatusEnum = pgEnum("prayer_status", [
  "pending",
  "prayed",
  "missed",
]);

/** Single-owner prayer reminder preferences (location + AlAdhan params). */
export const prayerSettings = pgTable("prayer_settings", {
  id: serial("id").primaryKey(),
  city: varchar("city", { length: 100 }).notNull().default("Timonium"),
  state: varchar("state", { length: 50 }).notNull().default("MD"),
  country: varchar("country", { length: 50 }).notNull().default("US"),
  /** Timonium, MD defaults; AlAdhan always uses coordinates (not city geocode). */
  latitude: varchar("latitude", { length: 20 }).notNull().default("39.437"),
  longitude: varchar("longitude", { length: 20 }).notNull().default("-76.62"),
  /** AlAdhan calculation method (2 = ISNA). */
  method: integer("method").notNull().default(2),
  /** AlAdhan Asr school: 0 = Shafi/Standard, 1 = Hanafi. */
  school: integer("school").notNull().default(0),
  snoozeOptionAMinutes: integer("snooze_option_a_minutes").notNull().default(10),
  snoozeOptionBMinutes: integer("snooze_option_b_minutes").notNull().default(20),
  reRemindIntervalMinutes: integer("re_remind_interval_minutes")
    .notNull()
    .default(15),
  fajrEnabled: boolean("fajr_enabled").notNull().default(true),
  dhuhrEnabled: boolean("dhuhr_enabled").notNull().default(true),
  asrEnabled: boolean("asr_enabled").notNull().default(true),
  maghribEnabled: boolean("maghrib_enabled").notNull().default(true),
  ishaEnabled: boolean("isha_enabled").notNull().default(true),
});

/** Cached daily prayer times (America/New_York calendar date, HH:mm wall clock). */
export const prayerTimes = pgTable("prayer_times", {
  id: serial("id").primaryKey(),
  prayerDate: date("prayer_date").notNull().unique(),
  fajr: varchar("fajr", { length: 5 }).notNull(),
  dhuhr: varchar("dhuhr", { length: 5 }).notNull(),
  asr: varchar("asr", { length: 5 }).notNull(),
  maghrib: varchar("maghrib", { length: 5 }).notNull(),
  isha: varchar("isha", { length: 5 }).notNull(),
  fetchedAt: timestamp("fetched_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const prayerLog = pgTable(
  "prayer_log",
  {
    id: serial("id").primaryKey(),
    prayerDate: date("prayer_date").notNull(),
    prayer: prayerNameEnum("prayer").notNull(),
    status: prayerStatusEnum("status").notNull().default("pending"),
    firstRemindedAt: timestamp("first_reminded_at", { withTimezone: true }),
    lastRemindedAt: timestamp("last_reminded_at", { withTimezone: true }),
    /** America/New_York minute key `YYYY-MM-DDTHH:mm` — prevents duplicate sends. */
    lastReminderMinuteKey: varchar("last_reminder_minute_key", { length: 20 }),
    snoozeUntil: timestamp("snooze_until", { withTimezone: true }),
    prayedAt: timestamp("prayed_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("prayer_log_date_prayer_unique").on(t.prayerDate, t.prayer),
    index("prayer_log_date_idx").on(t.prayerDate),
  ],
);

// ---------------------------------------------------------------------------
// v3 Money (personal finance) — table names prefixed fin_
// Amounts are integer cents; never floats. Reports use amountUsdCents.
// ---------------------------------------------------------------------------

export const finAccounts = pgTable("fin_accounts", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  type: text("type").notNull(), // cash | checking | savings | credit_card | other
  currency: text("currency").notNull().default("USD"),
  openingBalanceCents: bigint("opening_balance_cents", { mode: "number" })
    .notNull()
    .default(0),
  archived: boolean("archived").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  // Credit-card-only fields (null for other account types). Never store full PAN.
  creditLimitCents: bigint("credit_limit_cents", { mode: "number" }),
  statementDay: integer("statement_day"), // 1–31
  dueDay: integer("due_day"), // 1–31
  aprPct: numeric("apr_pct", { precision: 6, scale: 3 }),
  minPaymentCents: bigint("min_payment_cents", { mode: "number" }),
  /**
   * What I plan to pay each month (defaults to min when null).
   * 0 is valid and means nothing is planned (min/pay-in-full fallbacks are skipped).
   */
  plannedPaymentCents: bigint("planned_payment_cents", { mode: "number" }),
  /**
   * Next payment due date. A card is due/overdue in a month only when this date
   * falls in that month; null keeps the due-day based behavior.
   */
  nextPaymentDueDate: date("next_payment_due_date"),
  last4: text("last4"), // optional last 4 digits only
  lastDueRemindedFor: date("last_due_reminded_for"), // due date already reminded
  utilAlertActive: boolean("util_alert_active").notNull().default(false),
});

/** Installment plans on a credit card (e.g. "Laptop, $X/mo, N months left"). */
export const finCardInstallments = pgTable("fin_card_installments", {
  id: serial("id").primaryKey(),
  cardId: integer("card_id")
    .notNull()
    .references(() => finAccounts.id),
  name: text("name").notNull(),
  monthlyCents: bigint("monthly_cents", { mode: "number" }).notNull(),
  monthsLeft: integer("months_left").notNull(),
  startDate: date("start_date").notNull(),
  archived: boolean("archived").notNull().default(false),
});

export const finCategories = pgTable(
  "fin_categories",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    kind: text("kind").notNull(), // income | expense
    costType: text("cost_type"), // fixed | variable (expense only)
    monthlyBudgetCents: bigint("monthly_budget_cents", { mode: "number" }),
    icon: text("icon"),
    archived: boolean("archived").notNull().default(false),
  },
  (t) => [uniqueIndex("fin_categories_name_kind_unique").on(t.name, t.kind)],
);

export const finLoans = pgTable("fin_loans", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  lender: text("lender"),
  direction: text("direction").notNull().default("i_owe"), // i_owe | owed_to_me
  principalCents: bigint("principal_cents", { mode: "number" }).notNull(),
  currency: text("currency").notNull().default("USD"),
  fxRateToUsd: numeric("fx_rate_to_usd", { precision: 12, scale: 6 })
    .notNull()
    .default("1"),
  startDate: date("start_date"),
  interestRatePct: numeric("interest_rate_pct", { precision: 6, scale: 3 }),
  plannedMonthlyPaymentCents: bigint("planned_monthly_payment_cents", {
    mode: "number",
  }),
  /** Day of month the payment is due (1–31). Null = end of month. */
  dueDay: integer("due_day"),
  active: boolean("active").notNull().default(true),
  notes: text("notes"),
});

/** Written monthly money plan (markdown), one per month. Saved by Claude via MCP. */
export const finMonthPlans = pgTable("fin_month_plans", {
  id: serial("id").primaryKey(),
  month: text("month").notNull().unique(), // YYYY-MM
  content: text("content").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

/**
 * Paychecks I expect (date + amount + note). Counted in the plan's "Clear the
 * cards" math until marked received (then the real income transaction counts).
 */
export const finExpectedIncome = pgTable(
  "fin_expected_income",
  {
    id: serial("id").primaryKey(),
    date: date("date").notNull(),
    amountCents: bigint("amount_cents", { mode: "number" }).notNull(), // USD
    note: text("note"),
    received: boolean("received").notNull().default(false),
    receivedAt: timestamp("received_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  },
  (t) => [index("fin_expected_income_date_idx").on(t.date)],
);

export const finGoals = pgTable("fin_goals", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  targetCents: bigint("target_cents", { mode: "number" }).notNull(),
  currency: text("currency").notNull().default("USD"),
  targetDate: date("target_date"),
  active: boolean("active").notNull().default(true),
});

export const finRecurring = pgTable("fin_recurring", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  type: text("type").notNull(), // subscription | bill | income
  kind: text("kind").notNull(), // expense | income
  amountCents: bigint("amount_cents", { mode: "number" }).notNull(),
  currency: text("currency").notNull().default("USD"),
  cycle: text("cycle").notNull(), // weekly | monthly | quarterly | yearly
  nextDate: date("next_date").notNull(),
  categoryId: integer("category_id").references(() => finCategories.id),
  accountId: integer("account_id").references(() => finAccounts.id),
  remindDaysBefore: integer("remind_days_before").notNull().default(3),
  autoLog: boolean("auto_log").notNull().default(false),
  active: boolean("active").notNull().default(true),
  lastRemindedFor: date("last_reminded_for"),
  notes: text("notes"),
});

export const finTransactions = pgTable(
  "fin_transactions",
  {
    id: serial("id").primaryKey(),
    date: date("date").notNull(),
    kind: text("kind").notNull(), // income | expense | transfer | loan_payment | goal_contribution
    amountCents: bigint("amount_cents", { mode: "number" }).notNull(),
    currency: text("currency").notNull().default("USD"),
    fxRateToUsd: numeric("fx_rate_to_usd", { precision: 12, scale: 6 })
      .notNull()
      .default("1"),
    amountUsdCents: bigint("amount_usd_cents", { mode: "number" }).notNull(),
    accountId: integer("account_id").references(() => finAccounts.id),
    toAccountId: integer("to_account_id").references(() => finAccounts.id),
    categoryId: integer("category_id").references(() => finCategories.id),
    recurringId: integer("recurring_id").references(() => finRecurring.id),
    loanId: integer("loan_id").references(() => finLoans.id),
    goalId: integer("goal_id").references(() => finGoals.id),
    note: text("note"),
    source: text("source").notNull().default("web"), // web | telegram | csv | mcp | recurring
    importHash: text("import_hash").unique(),
    /**
     * Opening-balance entry: sets a starting balance but is not income/spending.
     * Counted in account balances, left out of month summaries, budgets, and plan totals.
     */
    isOpeningBalance: boolean("is_opening_balance").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  },
  (t) => [
    index("fin_transactions_date_idx").on(t.date),
    index("fin_transactions_category_idx").on(t.categoryId),
    index("fin_transactions_kind_idx").on(t.kind),
  ],
);

/** Single-row finance settings (id = 1). */
export const finSettings = pgTable("fin_settings", {
  id: integer("id").primaryKey().default(1),
  defaultCurrency: text("default_currency").default("USD"),
  aedToUsd: numeric("aed_to_usd", { precision: 12, scale: 6 }).default(
    "0.272294",
  ),
  pkrToUsd: numeric("pkr_to_usd", { precision: 12, scale: 6 }).default(
    "0.0036",
  ),
  monthStartDay: integer("month_start_day").default(1),
});

/** Keyword → category auto-categorize rules for CSV import. */
export const finCategoryRules = pgTable("fin_category_rules", {
  id: serial("id").primaryKey(),
  pattern: text("pattern").notNull(), // pipe-separated keywords, e.g. COSTCO|WALMART
  categoryId: integer("category_id")
    .notNull()
    .references(() => finCategories.id),
});

/**
 * Tracks which budget thresholds (80 / 100) were already alerted
 * for a category in a given YYYY-MM month.
 */
export const finBudgetAlerts = pgTable(
  "fin_budget_alerts",
  {
    id: serial("id").primaryKey(),
    categoryId: integer("category_id")
      .notNull()
      .references(() => finCategories.id),
    month: text("month").notNull(), // YYYY-MM
    threshold: integer("threshold").notNull(), // 80 | 100
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  },
  (t) => [
    uniqueIndex("fin_budget_alerts_cat_month_threshold_unique").on(
      t.categoryId,
      t.month,
      t.threshold,
    ),
  ],
);
