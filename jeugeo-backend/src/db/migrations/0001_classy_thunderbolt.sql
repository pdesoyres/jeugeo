CREATE TABLE "profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"name" text NOT NULL,
	"attempts" integer DEFAULT 3 NOT NULL,
	"lock_solved" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "login" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "profile_id" uuid;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "email" text;--> statement-breakpoint
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_account_id_users_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "profiles_name_lower_idx" ON "profiles" USING btree (lower("name"));--> statement-breakpoint
CREATE INDEX "profiles_account_idx" ON "profiles" USING btree ("account_id");--> statement-breakpoint
ALTER TABLE "games" ADD CONSTRAINT "games_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_lower_idx" ON "users" USING btree (lower("email"));--> statement-breakpoint
-- Data backfill (hand-written, drizzle-kit only generates DDL). Every existing
-- account gets one profile carrying its pseudo and its options, and its games are
-- repointed onto that profile. The unique index on lower(name) is safe here: it
-- mirrors the pre-existing unique index on lower(login).
INSERT INTO "profiles" ("account_id", "name", "attempts", "lock_solved", "created_at")
SELECT "id", "login", "attempts", "lock_solved", "created_at" FROM "users" WHERE "login" IS NOT NULL;--> statement-breakpoint
UPDATE "games" g SET "profile_id" = p."id" FROM "profiles" p WHERE p."account_id" = g."user_id";