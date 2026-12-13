ALTER TABLE "users" ADD COLUMN "last_sign_in_at" timestamp with time zone;--> statement-breakpoint
UPDATE "users" AS account
SET "last_sign_in_at" = latest.signed_in_at
FROM (
  SELECT "user_id", MAX("created_at") AS signed_in_at
  FROM "sessions"
  GROUP BY "user_id"
) AS latest
WHERE account."id" = latest."user_id";
