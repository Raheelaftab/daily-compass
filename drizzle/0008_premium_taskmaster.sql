CREATE TABLE "fin_budget_alerts" (
	"id" serial PRIMARY KEY NOT NULL,
	"category_id" integer NOT NULL,
	"month" text NOT NULL,
	"threshold" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE "fin_budget_alerts" ADD CONSTRAINT "fin_budget_alerts_category_id_fin_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."fin_categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "fin_budget_alerts_cat_month_threshold_unique" ON "fin_budget_alerts" USING btree ("category_id","month","threshold");
--> statement-breakpoint
-- Category rename (preserve id / FKs) + new categories
UPDATE "fin_categories"
SET "name" = 'Internet'
WHERE "name" = 'Phone & internet' AND "kind" = 'expense';
--> statement-breakpoint
INSERT INTO "fin_categories" ("name", "kind", "cost_type", "archived")
SELECT 'Mobile', 'expense', 'fixed', false
WHERE NOT EXISTS (
  SELECT 1 FROM "fin_categories" WHERE "name" = 'Mobile' AND "kind" = 'expense'
);
--> statement-breakpoint
INSERT INTO "fin_categories" ("name", "kind", "cost_type", "archived")
SELECT 'University fee', 'expense', 'fixed', false
WHERE NOT EXISTS (
  SELECT 1 FROM "fin_categories" WHERE "name" = 'University fee' AND "kind" = 'expense'
);
--> statement-breakpoint
INSERT INTO "fin_categories" ("name", "kind", "cost_type", "archived")
SELECT 'Pocket money', 'expense', 'variable', false
WHERE NOT EXISTS (
  SELECT 1 FROM "fin_categories" WHERE "name" = 'Pocket money' AND "kind" = 'expense'
);
