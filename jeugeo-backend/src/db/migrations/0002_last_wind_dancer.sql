ALTER TABLE "games" DROP CONSTRAINT "games_user_id_users_id_fk";
--> statement-breakpoint
DROP INDEX "games_user_idx";--> statement-breakpoint
ALTER TABLE "games" ALTER COLUMN "profile_id" SET NOT NULL;--> statement-breakpoint
CREATE INDEX "games_profile_idx" ON "games" USING btree ("profile_id");--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "attempts";--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "lock_solved";--> statement-breakpoint
ALTER TABLE "games" DROP COLUMN "user_id";