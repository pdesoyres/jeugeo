CREATE TABLE "email_verifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"email" text NOT NULL,
	"token_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "email_verified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "email_verifications" ADD CONSTRAINT "email_verifications_account_id_users_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "email_verifications_token_idx" ON "email_verifications" USING btree ("token_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "email_verifications_account_idx" ON "email_verifications" USING btree ("account_id");--> statement-breakpoint
-- Hand-written backfill (drizzle-kit only generates DDL). Every e-mail already in
-- the base was given before this feature existed, so nobody could have proved it:
-- leaving them all unverified would lock the entire user base out of the game
-- routes at the next boot. They are grandfathered in, stamped with the account's
-- own creation date rather than now() so the column keeps meaning "since when".
-- Accounts still on their old pseudo (email IS NULL) are untouched: they will
-- prove an address when they claim one.
UPDATE "users" SET "email_verified_at" = "created_at" WHERE "email" IS NOT NULL;