CREATE TABLE "application_draft_documents" (
	"id" text PRIMARY KEY NOT NULL,
	"student_id" text NOT NULL,
	"period_id" text NOT NULL,
	"unit" text NOT NULL,
	"requirement_index" integer NOT NULL,
	"requirement_name" text NOT NULL,
	"file_name" text NOT NULL,
	"mime_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"content" "bytea" NOT NULL,
	"uploaded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "application_draft_documents_slot_unique" UNIQUE("student_id","period_id","unit","requirement_index"),
	CONSTRAINT "application_draft_documents_unit_check" CHECK ("application_draft_documents"."unit" IN ('perpustakaan','akademik','kaprodi','keuangan','laboratorium','kemahasiswaan')),
	CONSTRAINT "application_draft_documents_mime_check" CHECK ("application_draft_documents"."mime_type" IN ('application/pdf','image/jpeg','image/png')),
	CONSTRAINT "application_draft_documents_size_check" CHECK ("application_draft_documents"."size_bytes" BETWEEN 1 AND 2097152 AND octet_length("application_draft_documents"."content") = "application_draft_documents"."size_bytes"),
	CONSTRAINT "application_draft_documents_req_index_check" CHECK ("application_draft_documents"."requirement_index" >= 0)
);
--> statement-breakpoint
ALTER TABLE "application_draft_documents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "application_draft_documents" ADD CONSTRAINT "application_draft_documents_student_id_users_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application_draft_documents" ADD CONSTRAINT "application_draft_documents_period_id_yudisium_periods_id_fk" FOREIGN KEY ("period_id") REFERENCES "public"."yudisium_periods"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "application_draft_documents_period_idx" ON "application_draft_documents" USING btree ("period_id");