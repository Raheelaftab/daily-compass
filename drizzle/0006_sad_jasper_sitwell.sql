CREATE TABLE "fin_accounts" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"type" text NOT NULL,
	"currency" text DEFAULT 'USD' NOT NULL,
	"opening_balance_cents" bigint DEFAULT 0 NOT NULL,
	"archived" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "fin_categories" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"cost_type" text,
	"monthly_budget_cents" bigint,
	"icon" text,
	"archived" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fin_goals" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"target_cents" bigint NOT NULL,
	"currency" text DEFAULT 'USD' NOT NULL,
	"target_date" date,
	"active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fin_loans" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"lender" text,
	"direction" text DEFAULT 'i_owe' NOT NULL,
	"principal_cents" bigint NOT NULL,
	"currency" text DEFAULT 'USD' NOT NULL,
	"fx_rate_to_usd" numeric(12, 6) DEFAULT '1' NOT NULL,
	"start_date" date,
	"interest_rate_pct" numeric(6, 3),
	"planned_monthly_payment_cents" bigint,
	"active" boolean DEFAULT true NOT NULL,
	"notes" text
);
--> statement-breakpoint
CREATE TABLE "fin_recurring" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"type" text NOT NULL,
	"kind" text NOT NULL,
	"amount_cents" bigint NOT NULL,
	"currency" text DEFAULT 'USD' NOT NULL,
	"cycle" text NOT NULL,
	"next_date" date NOT NULL,
	"category_id" integer,
	"account_id" integer,
	"remind_days_before" integer DEFAULT 3 NOT NULL,
	"auto_log" boolean DEFAULT false NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"last_reminded_for" date,
	"notes" text
);
--> statement-breakpoint
CREATE TABLE "fin_settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"default_currency" text DEFAULT 'USD',
	"aed_to_usd" numeric(12, 6) DEFAULT '0.272294',
	"pkr_to_usd" numeric(12, 6) DEFAULT '0.0036',
	"month_start_day" integer DEFAULT 1
);
--> statement-breakpoint
CREATE TABLE "fin_transactions" (
	"id" serial PRIMARY KEY NOT NULL,
	"date" date NOT NULL,
	"kind" text NOT NULL,
	"amount_cents" bigint NOT NULL,
	"currency" text DEFAULT 'USD' NOT NULL,
	"fx_rate_to_usd" numeric(12, 6) DEFAULT '1' NOT NULL,
	"amount_usd_cents" bigint NOT NULL,
	"account_id" integer,
	"to_account_id" integer,
	"category_id" integer,
	"recurring_id" integer,
	"loan_id" integer,
	"goal_id" integer,
	"note" text,
	"source" text DEFAULT 'web' NOT NULL,
	"import_hash" text,
	"created_at" timestamp with time zone DEFAULT now(),
	CONSTRAINT "fin_transactions_import_hash_unique" UNIQUE("import_hash")
);
--> statement-breakpoint
ALTER TABLE "fin_recurring" ADD CONSTRAINT "fin_recurring_category_id_fin_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."fin_categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fin_recurring" ADD CONSTRAINT "fin_recurring_account_id_fin_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."fin_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fin_transactions" ADD CONSTRAINT "fin_transactions_account_id_fin_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."fin_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fin_transactions" ADD CONSTRAINT "fin_transactions_to_account_id_fin_accounts_id_fk" FOREIGN KEY ("to_account_id") REFERENCES "public"."fin_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fin_transactions" ADD CONSTRAINT "fin_transactions_category_id_fin_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."fin_categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fin_transactions" ADD CONSTRAINT "fin_transactions_recurring_id_fin_recurring_id_fk" FOREIGN KEY ("recurring_id") REFERENCES "public"."fin_recurring"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fin_transactions" ADD CONSTRAINT "fin_transactions_loan_id_fin_loans_id_fk" FOREIGN KEY ("loan_id") REFERENCES "public"."fin_loans"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fin_transactions" ADD CONSTRAINT "fin_transactions_goal_id_fin_goals_id_fk" FOREIGN KEY ("goal_id") REFERENCES "public"."fin_goals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "fin_categories_name_kind_unique" ON "fin_categories" USING btree ("name","kind");--> statement-breakpoint
CREATE INDEX "fin_transactions_date_idx" ON "fin_transactions" USING btree ("date");--> statement-breakpoint
CREATE INDEX "fin_transactions_category_idx" ON "fin_transactions" USING btree ("category_id");--> statement-breakpoint
CREATE INDEX "fin_transactions_kind_idx" ON "fin_transactions" USING btree ("kind");