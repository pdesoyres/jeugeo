CREATE TABLE "auth_methods" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"subject" text NOT NULL,
	"secret" text,
	"email" text,
	"label" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "auth_methods" ADD CONSTRAINT "auth_methods_account_id_users_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "auth_methods_provider_subject_idx" ON "auth_methods" USING btree ("provider","subject");--> statement-breakpoint
CREATE UNIQUE INDEX "auth_methods_account_provider_idx" ON "auth_methods" USING btree ("account_id","provider");--> statement-breakpoint
CREATE INDEX "auth_methods_account_idx" ON "auth_methods" USING btree ("account_id");--> statement-breakpoint
-- Data backfill (hand-written, drizzle-kit only generates DDL). The password moves
-- out of "users" and becomes a sign-in method like any other, with the account id
-- as its subject. This MUST run before the DROP COLUMN below, or every existing
-- account loses its password.
INSERT INTO "auth_methods" ("account_id", "provider", "subject", "secret", "created_at")
SELECT "id", 'password', "id"::text, "password_hash", "created_at" FROM "users";--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "password_hash";