CREATE TABLE "games" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"played_at" timestamp with time zone DEFAULT now() NOT NULL,
	"mode" text NOT NULL,
	"kind" text NOT NULL,
	"score" integer NOT NULL,
	"found" integer NOT NULL,
	"total" integer NOT NULL,
	"perfect" integer NOT NULL,
	"wrong" integer NOT NULL,
	"avg_time_ms" integer NOT NULL,
	"avg_dist_km" integer,
	"duration_ms" integer NOT NULL,
	"rounds" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"login" text NOT NULL,
	"password_hash" text NOT NULL,
	"attempts" integer DEFAULT 3 NOT NULL,
	"lock_solved" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "games" ADD CONSTRAINT "games_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "games_user_idx" ON "games" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "games_mode_idx" ON "games" USING btree ("mode");--> statement-breakpoint
CREATE UNIQUE INDEX "users_login_lower_idx" ON "users" USING btree (lower("login"));