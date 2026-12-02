-- Utilities is variable (not fixed)
UPDATE "fin_categories"
SET "cost_type" = 'variable'
WHERE "name" = 'Utilities' AND "kind" = 'expense';
--> statement-breakpoint
-- Transport category (variable expense)
INSERT INTO "fin_categories" ("name", "kind", "cost_type", "archived")
SELECT 'Transport', 'expense', 'variable', false
WHERE NOT EXISTS (
  SELECT 1 FROM "fin_categories" WHERE "name" = 'Transport' AND "kind" = 'expense'
);
--> statement-breakpoint
-- Eating out: food delivery only (UBER EATS before Transport's UBER)
UPDATE "fin_category_rules" AS r
SET "pattern" = 'UBER EATS|DOORDASH|GRUBHUB'
FROM "fin_categories" AS c
WHERE r."category_id" = c."id"
  AND c."name" = 'Eating out'
  AND c."kind" = 'expense'
  AND r."pattern" = 'UBER|LYFT|DOORDASH|GRUBHUB';
--> statement-breakpoint
-- Transport rides rule (insert after Eating out so lower precedence by id)
INSERT INTO "fin_category_rules" ("pattern", "category_id")
SELECT 'UBER|LYFT', c."id"
FROM "fin_categories" AS c
WHERE c."name" = 'Transport' AND c."kind" = 'expense'
  AND NOT EXISTS (
    SELECT 1
    FROM "fin_category_rules" AS r
    WHERE r."category_id" = c."id"
      AND r."pattern" = 'UBER|LYFT'
  );
