CREATE TABLE "application_requirement_reviews" (
    "id" text PRIMARY KEY NOT NULL,
    "application_id" text NOT NULL,
    "unit" text NOT NULL,
    "requirement_index" integer NOT NULL,
    "status" text DEFAULT 'menunggu' NOT NULL,
    "reason" text,
    "reviewed_by" text,
    "reviewed_at" timestamp
    with
        time zone,
        "created_at" timestamp
    with
        time zone DEFAULT now () NOT NULL,
        "updated_at" timestamp
    with
        time zone DEFAULT now () NOT NULL,
        CONSTRAINT "application_requirement_reviews_app_unit_index_unique" UNIQUE (
            "application_id",
            "unit",
            "requirement_index"
        ),
        CONSTRAINT "application_requirement_reviews_unit_check" CHECK (
            "application_requirement_reviews"."unit" IN (
                'perpustakaan',
                'akademik',
                'kaprodi',
                'keuangan',
                'laboratorium',
                'kemahasiswaan'
            )
        ),
        CONSTRAINT "application_requirement_reviews_index_check" CHECK (
            "application_requirement_reviews"."requirement_index" >= 0
        ),
        CONSTRAINT "application_requirement_reviews_status_reason_check" CHECK (
            (
                "application_requirement_reviews"."status" = 'ditolak'
                AND "application_requirement_reviews"."reason" IS NOT NULL
                AND length(
                    btrim (
                        "application_requirement_reviews"."reason"
                    )
                ) BETWEEN 1 AND 500
                AND "application_requirement_reviews"."reason" = btrim (
                    "application_requirement_reviews"."reason"
                )
            )
            OR (
                "application_requirement_reviews"."status" IN ('menunggu', 'disetujui')
                AND "application_requirement_reviews"."reason" IS NULL
            )
        )
);
--> statement-breakpoint
ALTER TABLE "application_requirement_reviews" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "application_requirement_reviews"
ADD CONSTRAINT "application_requirement_reviews_application_id_yudisium_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."yudisium_applications" ("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "application_requirement_reviews"
ADD CONSTRAINT "application_requirement_reviews_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users" ("id") ON DELETE set null ON UPDATE no action;