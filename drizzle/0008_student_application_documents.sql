CREATE TABLE "application_document_contents" (
	"document_id" text PRIMARY KEY NOT NULL,
	"content" "bytea" NOT NULL
);
--> statement-breakpoint
ALTER TABLE "application_document_contents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "application_documents" (
	"id" text PRIMARY KEY NOT NULL,
	"application_id" text NOT NULL,
	"unit" text NOT NULL,
	"requirement_index" integer NOT NULL,
	"requirement_name" text NOT NULL,
	"file_name" text NOT NULL,
	"mime_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"uploaded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "application_documents_app_unit_req_unique" UNIQUE("application_id","unit","requirement_index"),
	CONSTRAINT "application_documents_unit_check" CHECK ("application_documents"."unit" IN ('perpustakaan','akademik','kaprodi','keuangan','laboratorium','kemahasiswaan')),
	CONSTRAINT "application_documents_mime_check" CHECK ("application_documents"."mime_type" IN ('application/pdf','image/jpeg','image/png')),
	CONSTRAINT "application_documents_size_check" CHECK ("application_documents"."size_bytes" > 0 AND "application_documents"."size_bytes" <= 2097152),
	CONSTRAINT "application_documents_req_index_check" CHECK ("application_documents"."requirement_index" >= 0)
);
--> statement-breakpoint
ALTER TABLE "application_documents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "application_document_contents" ADD CONSTRAINT "application_document_contents_document_id_application_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."application_documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application_documents" ADD CONSTRAINT "application_documents_application_id_yudisium_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."yudisium_applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "application_documents_app_unit_idx" ON "application_documents" USING btree ("application_id","unit");