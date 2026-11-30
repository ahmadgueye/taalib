CREATE TABLE "recitation_remarks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"author_id" uuid,
	"chapter_id" integer NOT NULL,
	"verse_start" integer,
	"verse_end" integer,
	"word_position" integer,
	"body" text NOT NULL,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recitation_remarks_verse_range" CHECK (("recitation_remarks"."verse_start" is null and "recitation_remarks"."verse_end" is null and "recitation_remarks"."word_position" is null)
        or ("recitation_remarks"."verse_start" >= 1 and "recitation_remarks"."verse_end" >= "recitation_remarks"."verse_start"
          and ("recitation_remarks"."word_position" is null
            or ("recitation_remarks"."word_position" >= 1 and "recitation_remarks"."verse_end" = "recitation_remarks"."verse_start"))))
);
--> statement-breakpoint
ALTER TABLE "recitation_remarks" ADD CONSTRAINT "recitation_remarks_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recitation_remarks" ADD CONSTRAINT "recitation_remarks_author_id_profiles_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "recitation_remarks_user_chapter_idx" ON "recitation_remarks" USING btree ("user_id","chapter_id");--> statement-breakpoint
-- RLS : les remarques ne s'écrivent que côté serveur (Drizzle, actions
-- réservées à l'admin). Via l'API Supabase, l'élève ne lit que les siennes.
ALTER TABLE "recitation_remarks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "users read own recitation remarks" ON "recitation_remarks" FOR SELECT USING (auth.uid() = user_id);--> statement-breakpoint
-- Le suivi de mémorisation est désormais tenu par l'admin après chaque
-- récitation : l'élève le lit mais ne peut plus l'écrire lui-même.
DROP POLICY IF EXISTS "users insert own memorization" ON "quran_memorization";--> statement-breakpoint
DROP POLICY IF EXISTS "users update own memorization" ON "quran_memorization";--> statement-breakpoint
DROP POLICY IF EXISTS "users delete own memorization" ON "quran_memorization";
