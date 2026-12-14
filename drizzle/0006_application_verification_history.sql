CREATE TABLE "application_verification_events" (
	"id" text PRIMARY KEY NOT NULL,
	"application_id" text NOT NULL,
	"unit" text NOT NULL,
	"event_type" text NOT NULL,
	"decision_status" text NOT NULL,
	"reason" text,
	"actor_id" text,
	"actor_name" text NOT NULL,
	"actor_email" text,
	"actor_role" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "application_verification_events_unit_check" CHECK ("application_verification_events"."unit" IN ('perpustakaan','akademik','kaprodi','keuangan','laboratorium','kemahasiswaan')),
	CONSTRAINT "application_verification_events_type_status_check" CHECK ((("application_verification_events"."event_type" = 'approved' AND "application_verification_events"."decision_status" = 'disetujui' AND "application_verification_events"."actor_role" = 'verifikator') OR ("application_verification_events"."event_type" = 'rejected' AND "application_verification_events"."decision_status" = 'ditolak' AND "application_verification_events"."actor_role" = 'verifikator' AND "application_verification_events"."reason" IS NOT NULL AND btrim("application_verification_events"."reason") <> '') OR ("application_verification_events"."event_type" = 'resubmitted' AND "application_verification_events"."decision_status" = 'menunggu' AND "application_verification_events"."actor_role" = 'mahasiswa')))
);
--> statement-breakpoint
ALTER TABLE "application_verification_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "application_verification_events" ADD CONSTRAINT "application_verification_events_application_id_yudisium_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."yudisium_applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application_verification_events" ADD CONSTRAINT "application_verification_events_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "application_verification_events_app_created_idx" ON "application_verification_events" USING btree ("application_id","created_at");--> statement-breakpoint
CREATE INDEX "application_verification_events_app_unit_created_idx" ON "application_verification_events" USING btree ("application_id","unit","created_at");