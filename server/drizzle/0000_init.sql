CREATE TYPE "public"."ai_recommendation" AS ENUM('shortlist', 'reject', 'review');--> statement-breakpoint
CREATE TYPE "public"."job_status" AS ENUM('open', 'closed');--> statement-breakpoint
CREATE TYPE "public"."processing_status" AS ENUM('queued', 'processing', 'scored', 'failed');--> statement-breakpoint
CREATE TYPE "public"."review_status" AS ENUM('new', 'shortlisted', 'rejected', 'interview', 'hired');--> statement-breakpoint
CREATE TABLE "applications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_id" uuid NOT NULL,
	"candidate_name" text NOT NULL,
	"candidate_email" text NOT NULL,
	"resume_path" text NOT NULL,
	"resume_original_name" text NOT NULL,
	"resume_text" text,
	"resume_embedding" double precision[],
	"processing_status" "processing_status" DEFAULT 'queued' NOT NULL,
	"processing_error" text,
	"similarity_score" double precision,
	"llm_score" integer,
	"final_score" double precision,
	"ai_recommendation" "ai_recommendation",
	"ai_decision_reason" text,
	"strengths" jsonb,
	"weaknesses" jsonb,
	"interview_questions" jsonb,
	"review_status" "review_status" DEFAULT 'new' NOT NULL,
	"review_note" text,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "applications_job_email_unique" UNIQUE("job_id","candidate_email")
);
--> statement-breakpoint
CREATE TABLE "jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"recruiter_id" uuid NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"requirements" text NOT NULL,
	"status" "job_status" DEFAULT 'open' NOT NULL,
	"embedding" double precision[],
	"embedding_updated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"password_hash" text NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_recruiter_id_users_id_fk" FOREIGN KEY ("recruiter_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "applications_job_final_score_idx" ON "applications" USING btree ("job_id","final_score" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "applications_id_email_idx" ON "applications" USING btree ("id","candidate_email");--> statement-breakpoint
CREATE INDEX "applications_job_created_idx" ON "applications" USING btree ("job_id","created_at");--> statement-breakpoint
CREATE INDEX "jobs_recruiter_created_idx" ON "jobs" USING btree ("recruiter_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "jobs_status_created_idx" ON "jobs" USING btree ("status","created_at" DESC NULLS LAST);