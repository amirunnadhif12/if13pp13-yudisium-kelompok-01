ALTER TABLE "users" DROP CONSTRAINT "users_profile_check";--> statement-breakpoint
ALTER TABLE "user_access_changes" DROP CONSTRAINT "user_access_changes_actor_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "user_access_changes" DROP CONSTRAINT "user_access_changes_user_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "user_access_changes" ALTER COLUMN "next_unit" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "user_access_changes" ADD COLUMN "actor_name" text;--> statement-breakpoint
UPDATE "user_access_changes" AS change SET "actor_name" = actor."name" FROM "users" AS actor WHERE change."actor_id" = actor."id";--> statement-breakpoint
ALTER TABLE "user_access_changes" ALTER COLUMN "actor_name" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "user_access_changes" ADD COLUMN "action" text DEFAULT 'assignment' NOT NULL;--> statement-breakpoint
ALTER TABLE "user_access_changes" ADD COLUMN "reason" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "frozen" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX "user_access_changes_user_created_idx" ON "user_access_changes" USING btree ("user_id","created_at");--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_profile_check" CHECK (("users"."nim" IS NULL) = ("users"."study_program_code" IS NULL));
