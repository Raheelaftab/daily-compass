CREATE TABLE "fin_expected_income" (
	"id" serial PRIMARY KEY NOT NULL,
	"date" date NOT NULL,
	"amount_cents" bigint NOT NULL,
	"note" text,
	"received" boolean DEFAULT false NOT NULL,
	"received_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX "fin_expected_income_date_idx" ON "fin_expected_income" USING btree ("date");