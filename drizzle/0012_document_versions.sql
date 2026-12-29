ALTER TABLE "application_documents" DROP CONSTRAINT "application_documents_app_unit_req_unique";--> statement-breakpoint
ALTER TABLE "application_documents" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "application_documents" ADD COLUMN "superseded_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "application_documents" ADD COLUMN "rejection_reason" text;--> statement-breakpoint
ALTER TABLE "application_documents" ADD COLUMN "rejected_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "application_documents_current_unique" ON "application_documents" USING btree ("application_id","unit","requirement_index") WHERE "application_documents"."superseded_at" IS NULL;--> statement-breakpoint
ALTER TABLE "application_documents" ADD CONSTRAINT "application_documents_app_unit_req_version_unique" UNIQUE("application_id","unit","requirement_index","version");--> statement-breakpoint
ALTER TABLE "application_documents" ADD CONSTRAINT "application_documents_version_check" CHECK ("application_documents"."version" >= 1);--> statement-breakpoint
ALTER TABLE "application_documents" ADD CONSTRAINT "application_documents_superseded_check" CHECK (("application_documents"."superseded_at" IS NULL) = ("application_documents"."rejection_reason" IS NULL));