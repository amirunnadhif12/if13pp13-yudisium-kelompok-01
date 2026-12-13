CREATE TABLE "application_unit_reviews" (
	"id" text PRIMARY KEY NOT NULL,
	"application_id" text NOT NULL,
	"unit" text NOT NULL,
	"status" text DEFAULT 'menunggu' NOT NULL,
	"note" text,
	"reviewer_id" text,
	"reviewer_name" text,
	"decided_at" timestamp with time zone,
	"resubmitted_at" timestamp with time zone,
	"revision_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "application_unit_reviews_app_unit_unique" UNIQUE("application_id","unit"),
	CONSTRAINT "application_unit_reviews_unit_check" CHECK ("application_unit_reviews"."unit" IN ('perpustakaan','akademik','kaprodi','keuangan','laboratorium','kemahasiswaan')),
	CONSTRAINT "application_unit_reviews_status_check" CHECK ("application_unit_reviews"."status" IN ('menunggu','disetujui','ditolak')),
	CONSTRAINT "application_unit_reviews_revision_check" CHECK ("application_unit_reviews"."revision_count" >= 0)
);
--> statement-breakpoint
ALTER TABLE "application_unit_reviews" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "yudisium_applications" (
	"id" text PRIMARY KEY NOT NULL,
	"student_id" text NOT NULL,
	"period_id" text NOT NULL,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "yudisium_applications_student_period_unique" UNIQUE("student_id","period_id")
);
--> statement-breakpoint
ALTER TABLE "yudisium_applications" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "yudisium_periods" (
	"id" text PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"starts_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"is_active" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "yudisium_periods_code_unique" UNIQUE("code")
);
--> statement-breakpoint
ALTER TABLE "yudisium_periods" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "application_unit_reviews" ADD CONSTRAINT "application_unit_reviews_application_id_yudisium_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."yudisium_applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application_unit_reviews" ADD CONSTRAINT "application_unit_reviews_reviewer_id_users_id_fk" FOREIGN KEY ("reviewer_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "yudisium_applications" ADD CONSTRAINT "yudisium_applications_student_id_users_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "yudisium_applications" ADD CONSTRAINT "yudisium_applications_period_id_yudisium_periods_id_fk" FOREIGN KEY ("period_id") REFERENCES "public"."yudisium_periods"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "application_unit_reviews_app_idx" ON "application_unit_reviews" USING btree ("application_id");--> statement-breakpoint
CREATE INDEX "application_unit_reviews_unit_status_idx" ON "application_unit_reviews" USING btree ("unit","status");--> statement-breakpoint
CREATE INDEX "yudisium_applications_period_idx" ON "yudisium_applications" USING btree ("period_id");--> statement-breakpoint
CREATE INDEX "yudisium_applications_student_idx" ON "yudisium_applications" USING btree ("student_id");--> statement-breakpoint
CREATE INDEX "yudisium_applications_submitted_idx" ON "yudisium_applications" USING btree ("submitted_at");--> statement-breakpoint
CREATE INDEX "yudisium_periods_active_idx" ON "yudisium_periods" USING btree ("is_active");