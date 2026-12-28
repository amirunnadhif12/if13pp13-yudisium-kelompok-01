CREATE TABLE "user_profiles" (
	"user_id" text PRIMARY KEY NOT NULL,
	"phone" text,
	"avatar" "bytea",
	"avatar_mime_type" text,
	"avatar_updated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_profiles_phone_check" CHECK ("user_profiles"."phone" ~ '^[+][1-9][0-9]{7,14}$'),
	CONSTRAINT "user_profiles_avatar_check" CHECK (("user_profiles"."avatar" IS NULL AND "user_profiles"."avatar_mime_type" IS NULL AND "user_profiles"."avatar_updated_at" IS NULL) OR ("user_profiles"."avatar" IS NOT NULL AND "user_profiles"."avatar_mime_type" IS NOT NULL AND "user_profiles"."avatar_mime_type" IN ('image/jpeg','image/png') AND "user_profiles"."avatar_updated_at" IS NOT NULL AND octet_length("user_profiles"."avatar") BETWEEN 1 AND 524288))
);
--> statement-breakpoint
ALTER TABLE "user_profiles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;