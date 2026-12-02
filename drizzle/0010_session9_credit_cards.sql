ALTER TABLE "fin_accounts" ADD COLUMN "credit_limit_cents" bigint;--> statement-breakpoint
ALTER TABLE "fin_accounts" ADD COLUMN "statement_day" integer;--> statement-breakpoint
ALTER TABLE "fin_accounts" ADD COLUMN "due_day" integer;--> statement-breakpoint
ALTER TABLE "fin_accounts" ADD COLUMN "apr_pct" numeric(6, 3);--> statement-breakpoint
ALTER TABLE "fin_accounts" ADD COLUMN "min_payment_cents" bigint;--> statement-breakpoint
ALTER TABLE "fin_accounts" ADD COLUMN "last4" text;--> statement-breakpoint
ALTER TABLE "fin_accounts" ADD COLUMN "last_due_reminded_for" date;--> statement-breakpoint
ALTER TABLE "fin_accounts" ADD COLUMN "util_alert_active" boolean DEFAULT false NOT NULL;