import { config } from "dotenv";

config({ path: ".env.local" });

const AREA_SEED = [
  {
    sortOrder: 1,
    name: "Master's degree",
    slug: "masters",
    color: "purple",
    weeklyTargetMinutes: 180,
  },
  {
    sortOrder: 2,
    name: "Job search",
    slug: "job-search",
    color: "blue",
    weeklyTargetMinutes: 150,
  },
  {
    sortOrder: 3,
    name: "Rinoviy",
    slug: "rinoviy",
    color: "teal",
    weeklyTargetMinutes: 150,
  },
  {
    sortOrder: 4,
    name: "Dubai office",
    slug: "dubai-office",
    color: "orange",
    weeklyTargetMinutes: null,
  },
  {
    sortOrder: 5,
    name: "Hungry Theory",
    slug: "hungry-theory",
    color: "red",
    weeklyTargetMinutes: 60,
  },
  {
    sortOrder: 6,
    name: "Family",
    slug: "family",
    color: "green",
    weeklyTargetMinutes: null,
  },
  {
    sortOrder: 7,
    name: "Health & habits",
    slug: "health",
    color: "yellow",
    weeklyTargetMinutes: 60,
  },
  {
    sortOrder: 8,
    name: "Personal",
    slug: "personal",
    color: "gray",
    weeklyTargetMinutes: null,
  },
] as const;

const HABIT_SEED = [
  { name: "Healthy breakfast", sortOrder: 1 },
  { name: "No junk food after 9pm", sortOrder: 2 },
  { name: "8 glasses of water", sortOrder: 3 },
  { name: "20-minute walk", sortOrder: 4 },
] as const;

const FIN_ACCOUNT_SEED = [
  { name: "Cash", type: "cash" },
  { name: "Checking", type: "checking" },
  { name: "Credit card", type: "credit_card" },
  { name: "Savings", type: "savings" },
] as const;

const FIN_INCOME_CATEGORY_SEED = [
  "Salary",
  "Pangea",
  "Rinoviy",
  "Other income",
] as const;

const FIN_EXPENSE_FIXED_SEED = [
  "Rent",
  "Internet",
  "Mobile",
  "University fee",
  "Car payment",
  "Car insurance",
  "Subscriptions",
  "Loan repayment",
  "Family support (sent home)",
] as const;

const FIN_EXPENSE_VARIABLE_SEED = [
  "Utilities",
  "Groceries",
  "Eating out",
  "Gas",
  "Transport",
  "Shopping",
  "Health",
  "Entertainment",
  "Travel",
  "Gifts",
  "Pocket money",
  "Other",
] as const;

async function seed() {
  // Dynamic imports so dotenv loads before DATABASE_URL is read.
  const { eq } = await import("drizzle-orm");
  const { db } = await import("./index");
  const {
    areas,
    finAccounts,
    finCategories,
    finCategoryRules,
    finSettings,
    habits,
    telegramSettings,
  } = await import("./schema");
  const { DEFAULT_CATEGORY_RULE_PATTERNS } = await import(
    "@/lib/money/csv-import"
  );

  for (const area of AREA_SEED) {
    await db
      .insert(areas)
      .values({
        name: area.name,
        slug: area.slug,
        color: area.color,
        weeklyTargetMinutes: area.weeklyTargetMinutes,
        sortOrder: area.sortOrder,
        isActive: true,
      })
      .onConflictDoUpdate({
        target: areas.slug,
        set: {
          name: area.name,
          color: area.color,
          weeklyTargetMinutes: area.weeklyTargetMinutes,
          sortOrder: area.sortOrder,
          isActive: true,
        },
      });
  }

  const [healthArea] = await db
    .select()
    .from(areas)
    .where(eq(areas.slug, "health"))
    .limit(1);

  if (!healthArea) {
    throw new Error('Seed failed: area with slug "health" not found');
  }

  for (const habit of HABIT_SEED) {
    const [existing] = await db
      .select()
      .from(habits)
      .where(eq(habits.name, habit.name))
      .limit(1);

    if (existing) {
      await db
        .update(habits)
        .set({
          areaId: healthArea.id,
          isActive: true,
          sortOrder: habit.sortOrder,
        })
        .where(eq(habits.id, existing.id));
    } else {
      await db.insert(habits).values({
        name: habit.name,
        areaId: healthArea.id,
        isActive: true,
        sortOrder: habit.sortOrder,
      });
    }
  }

  const [telegramRow] = await db.select().from(telegramSettings).limit(1);
  if (!telegramRow) {
    await db.insert(telegramSettings).values({});
  }

  // Finance seed — only when tables are empty (idempotent for first run).
  const [existingAccount] = await db.select().from(finAccounts).limit(1);
  if (!existingAccount) {
    await db.insert(finAccounts).values(
      FIN_ACCOUNT_SEED.map((account) => ({
        name: account.name,
        type: account.type,
        currency: "USD",
        openingBalanceCents: 0,
        archived: false,
      })),
    );
  }

  const [existingCategory] = await db.select().from(finCategories).limit(1);
  if (!existingCategory) {
    await db.insert(finCategories).values([
      ...FIN_INCOME_CATEGORY_SEED.map((name) => ({
        name,
        kind: "income",
        costType: null,
      })),
      ...FIN_EXPENSE_FIXED_SEED.map((name) => ({
        name,
        kind: "expense",
        costType: "fixed",
      })),
      ...FIN_EXPENSE_VARIABLE_SEED.map((name) => ({
        name,
        kind: "expense",
        costType: "variable",
      })),
    ]);
  }

  const [finSettingsRow] = await db.select().from(finSettings).limit(1);
  if (!finSettingsRow) {
    await db.insert(finSettings).values({ id: 1 });
  }

  const [existingRule] = await db.select().from(finCategoryRules).limit(1);
  if (!existingRule) {
    const cats = await db.select().from(finCategories);
    const byName = new Map(cats.map((c) => [c.name, c.id]));
    const ruleRows = DEFAULT_CATEGORY_RULE_PATTERNS.flatMap((rule) => {
      const categoryId = byName.get(rule.categoryName);
      if (categoryId == null) return [];
      return [{ pattern: rule.pattern, categoryId }];
    });
    if (ruleRows.length > 0) {
      await db.insert(finCategoryRules).values(ruleRows);
    }
  }

  console.log(
    "Seed complete: 8 areas, 4 habits, telegram settings, finance defaults",
  );
}

seed()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });
