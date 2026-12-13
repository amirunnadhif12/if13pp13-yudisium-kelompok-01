CREATE TABLE "user_access_changes" (
	"id" text PRIMARY KEY NOT NULL,
	"actor_id" text NOT NULL,
	"user_id" text NOT NULL,
	"previous_role" text NOT NULL,
	"previous_unit" text,
	"previous_study_program_code" text,
	"next_role" text NOT NULL,
	"next_unit" text NOT NULL,
	"next_study_program_code" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user_access_changes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON TABLE "user_access_changes" FROM PUBLIC;--> statement-breakpoint
DO $$
DECLARE
	api_role text;
BEGIN
	FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated', 'service_role')
	LOOP
		EXECUTE format('REVOKE ALL ON TABLE public.user_access_changes FROM %I', api_role);
	END LOOP;
END $$;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "verifier_study_program_code" text;--> statement-breakpoint
ALTER TABLE "user_access_changes" ADD CONSTRAINT "user_access_changes_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_access_changes" ADD CONSTRAINT "user_access_changes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_verifier_program_check" CHECK ("users"."verifier_study_program_code" IS NULL OR ("users"."role" = 'verifikator' AND "users"."verifier_unit" IS NOT DISTINCT FROM 'kaprodi'));
