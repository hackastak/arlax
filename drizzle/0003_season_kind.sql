CREATE TYPE "public"."season_kind" AS ENUM('season', 'clinic', 'tryout');--> statement-breakpoint
ALTER TABLE "seasons" ADD COLUMN "kind" "season_kind" DEFAULT 'season' NOT NULL;