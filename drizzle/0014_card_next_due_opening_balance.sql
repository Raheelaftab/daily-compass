ALTER TABLE "fin_accounts" ADD COLUMN "next_payment_due_date" date;--> statement-breakpoint
ALTER TABLE "fin_transactions" ADD COLUMN "is_opening_balance" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- Flag the entries that were logged as opening balances (card balances, opening cash).
-- They keep setting the starting balances but stop counting as income/spending.
UPDATE "fin_transactions" SET "is_opening_balance" = true WHERE "kind" IN ('income', 'expense') AND ("note" ILIKE 'Opening balance%' OR "note" ILIKE 'Opening cash%');
