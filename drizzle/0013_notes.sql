CREATE TYPE "public"."note_status" AS ENUM('open', 'done');--> statement-breakpoint
CREATE TYPE "public"."note_type" AS ENUM('decision', 'idea', 'follow_up', 'context');--> statement-breakpoint
CREATE TABLE "notes" (
	"id" serial PRIMARY KEY NOT NULL,
	"area_id" integer,
	"title" varchar(200) NOT NULL,
	"body" text NOT NULL,
	"type" "note_type" DEFAULT 'context' NOT NULL,
	"status" "note_status" DEFAULT 'open' NOT NULL,
	"pinned" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "notes" ADD CONSTRAINT "notes_area_id_areas_id_fk" FOREIGN KEY ("area_id") REFERENCES "public"."areas"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "notes_area_created_idx" ON "notes" USING btree ("area_id","created_at" DESC NULLS LAST);