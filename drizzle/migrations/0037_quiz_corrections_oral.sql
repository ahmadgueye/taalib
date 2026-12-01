CREATE TYPE "public"."quiz_format" AS ENUM('ecrit', 'oral');--> statement-breakpoint
CREATE TYPE "public"."tentative_status" AS ENUM('corrigee', 'a_corriger');--> statement-breakpoint
ALTER TYPE "public"."question_type" ADD VALUE 'reponse_libre';--> statement-breakpoint
ALTER TYPE "public"."question_type" ADD VALUE 'critere_oral';--> statement-breakpoint
CREATE TABLE "quiz_reponses_notees" (
	"tentative_id" uuid NOT NULL,
	"question_id" uuid NOT NULL,
	"answer" text,
	"points" numeric(5, 1),
	"comment" text,
	CONSTRAINT "quiz_reponses_notees_tentative_id_question_id_pk" PRIMARY KEY("tentative_id","question_id")
);
--> statement-breakpoint
ALTER TABLE "quiz_tentatives" ALTER COLUMN "score" SET DATA TYPE numeric(6, 1);--> statement-breakpoint
-- 1 point par question jusqu'ici : les scores existants restent valables.
ALTER TABLE "quiz_tentatives" ALTER COLUMN "total_questions" SET DATA TYPE numeric(6, 1);--> statement-breakpoint
ALTER TABLE "quiz_tentatives" RENAME COLUMN "total_questions" TO "total_points";--> statement-breakpoint
ALTER TABLE "quiz" ADD COLUMN "format" "quiz_format" DEFAULT 'ecrit' NOT NULL;--> statement-breakpoint
ALTER TABLE "quiz_questions" ADD COLUMN "preparation" text;--> statement-breakpoint
ALTER TABLE "quiz_questions" ADD COLUMN "points" numeric(5, 1) DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "quiz_tentatives" ADD COLUMN "status" "tentative_status" DEFAULT 'corrigee' NOT NULL;--> statement-breakpoint
ALTER TABLE "quiz_tentatives" ADD COLUMN "comment" text;--> statement-breakpoint
ALTER TABLE "quiz_tentatives" ADD COLUMN "graded_by" uuid;--> statement-breakpoint
ALTER TABLE "quiz_tentatives" ADD COLUMN "graded_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "quiz_reponses_notees" ADD CONSTRAINT "quiz_reponses_notees_tentative_id_quiz_tentatives_id_fk" FOREIGN KEY ("tentative_id") REFERENCES "public"."quiz_tentatives"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_reponses_notees" ADD CONSTRAINT "quiz_reponses_notees_question_id_quiz_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."quiz_questions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_tentatives" ADD CONSTRAINT "quiz_tentatives_graded_by_profiles_id_fk" FOREIGN KEY ("graded_by") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;;--> statement-breakpoint
-- RLS : comme quiz_extra_attempts, réservée aux contributeurs via l'API
-- Supabase. Les réponses libres et les notes ne s'écrivent que côté serveur
-- (Drizzle) : submitQuizAttempt, gradeCopy et recordOralSession.
ALTER TABLE "quiz_reponses_notees" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "contributors read quiz_reponses_notees" ON "quiz_reponses_notees" FOR SELECT USING (public.is_contributor());--> statement-breakpoint
CREATE POLICY "contributors write quiz_reponses_notees" ON "quiz_reponses_notees" FOR INSERT WITH CHECK (public.is_contributor());--> statement-breakpoint
CREATE POLICY "contributors update quiz_reponses_notees" ON "quiz_reponses_notees" FOR UPDATE USING (public.is_contributor());--> statement-breakpoint
CREATE POLICY "contributors delete quiz_reponses_notees" ON "quiz_reponses_notees" FOR DELETE USING (public.is_contributor());
