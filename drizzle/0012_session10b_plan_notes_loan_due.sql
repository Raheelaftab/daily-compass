CREATE TABLE "fin_month_plans" (
	"id" serial PRIMARY KEY NOT NULL,
	"month" text NOT NULL,
	"content" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now(),
	"updated_at" timestamp with time zone DEFAULT now(),
	CONSTRAINT "fin_month_plans_month_unique" UNIQUE("month")
);
--> statement-breakpoint
ALTER TABLE "fin_loans" ADD COLUMN "due_day" integer;