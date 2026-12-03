CREATE TABLE "fin_card_installments" (
	"id" serial PRIMARY KEY NOT NULL,
	"card_id" integer NOT NULL,
	"name" text NOT NULL,
	"monthly_cents" bigint NOT NULL,
	"months_left" integer NOT NULL,
	"start_date" date NOT NULL,
	"archived" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
ALTER TABLE "fin_accounts" ADD COLUMN "planned_payment_cents" bigint;--> statement-breakpoint
ALTER TABLE "fin_card_installments" ADD CONSTRAINT "fin_card_installments_card_id_fin_accounts_id_fk" FOREIGN KEY ("card_id") REFERENCES "public"."fin_accounts"("id") ON DELETE no action ON UPDATE no action;