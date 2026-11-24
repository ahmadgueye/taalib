"use server";

import { and, eq, gte, lte } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireAdmin } from "@/lib/auth/get-session";
import { db } from "@/lib/db";
import { toRecitationRemark } from "@/lib/db/queries/recitation-remarks";
import { quranMemorization, recitationRemarks } from "@/lib/db/schema";
import { getChapters } from "@/lib/quran/queries";
import type { RecitationRemark } from "@/lib/quran/recitation-remarks";

// Suivi du Coran tenu par l'administrateur après chaque récitation : l'élève
// ne fait que lire ce qui est écrit ici (statuts dans quran_memorization,
// remarques dans recitation_remarks).

// Les pages élève lisent ces données à chaque requête ; on invalide quand
// même au cas où une version serait gardée en cache côté routeur.
function revalidateStudentPages() {
  revalidatePath("/memorisation");
  revalidatePath("/coran");
  revalidatePath("/compte");
}

const statusSchema = z.enum(["en_cours", "a_renforcer", "maitrise"]);

const rangeSchema = z
  .object({
    userId: z.string().uuid(),
    chapterId: z.number().int().min(1).max(114),
    from: z.number().int().min(1),
    to: z.number().int().min(1),
    status: statusSchema.nullable(),
  })
  .refine((v) => v.to >= v.from);

async function findChapter(chapterId: number) {
  const chapters = await getChapters();
  return chapters.find((c) => c.id === chapterId) ?? null;
}

// Applique un statut (ou l'efface, status null) à une plage de versets d'un
// élève : un seul upsert pour toute la plage, pour qu'« 1 à 60 maîtrisés »
// reste un seul aller-retour.
export async function setVersesStatus(
  userId: string,
  chapterId: number,
  from: number,
  to: number,
  status: z.infer<typeof statusSchema> | null
): Promise<{ error?: string }> {
  await requireAdmin();

  const parsed = rangeSchema.safeParse({ userId, chapterId, from, to, status });
  if (!parsed.success) return { error: "Plage de versets invalide." };

  const chapter = await findChapter(parsed.data.chapterId);
  if (!chapter) return { error: "Sourate inconnue." };
  if (parsed.data.to > chapter.versesCount) {
    return {
      error: `${chapter.nameSimple} ne compte que ${chapter.versesCount} versets.`,
    };
  }

  const { userId: student, chapterId: id, from: start, to: end } = parsed.data;

  if (parsed.data.status === null) {
    await db
      .delete(quranMemorization)
      .where(
        and(
          eq(quranMemorization.userId, student),
          eq(quranMemorization.chapterId, id),
          gte(quranMemorization.verseNumber, start),
          lte(quranMemorization.verseNumber, end)
        )
      );
  } else {
    const next = parsed.data.status;
    const rows = Array.from({ length: end - start + 1 }, (_, i) => ({
      userId: student,
      chapterId: id,
      verseNumber: start + i,
      verseKey: `${id}:${start + i}`,
      status: next,
    }));
    await db
      .insert(quranMemorization)
      .values(rows)
      .onConflictDoUpdate({
        target: [quranMemorization.userId, quranMemorization.verseKey],
        set: { status: next, updatedAt: new Date() },
      });
  }

  revalidateStudentPages();
  return {};
}

const remarkSchema = z
  .object({
    userId: z.string().uuid(),
    chapterId: z.number().int().min(1).max(114),
    verseStart: z.number().int().min(1).nullable(),
    verseEnd: z.number().int().min(1).nullable(),
    wordPosition: z.number().int().min(1).nullable(),
    body: z.string().trim().min(1, "La remarque est vide.").max(2000),
  })
  .refine(
    (v) =>
      v.verseStart === null
        ? v.verseEnd === null && v.wordPosition === null
        : v.verseEnd !== null &&
          v.verseEnd >= v.verseStart &&
          (v.wordPosition === null || v.verseEnd === v.verseStart),
    { message: "Versets invalides." }
  );

export type NewRemarkInput = z.input<typeof remarkSchema>;

// Ajoute une remarque. Si elle vise un mot précis, l'élève a buté dessus :
// le verset passe « à renforcer » dans la même transaction, pour que la
// carte et le lecteur le montrent tout de suite.
export async function addRemark(
  input: NewRemarkInput
): Promise<{ error?: string; remark?: RecitationRemark }> {
  const admin = await requireAdmin();

  const parsed = remarkSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Remarque invalide." };
  }
  const data = parsed.data;

  const chapter = await findChapter(data.chapterId);
  if (!chapter) return { error: "Sourate inconnue." };
  if (data.verseEnd !== null && data.verseEnd > chapter.versesCount) {
    return {
      error: `${chapter.nameSimple} ne compte que ${chapter.versesCount} versets.`,
    };
  }

  const row = await db.transaction(async (tx) => {
    const [inserted] = await tx
      .insert(recitationRemarks)
      .values({ ...data, authorId: admin.id })
      .returning();

    if (data.wordPosition !== null && data.verseStart !== null) {
      await tx
        .insert(quranMemorization)
        .values({
          userId: data.userId,
          chapterId: data.chapterId,
          verseNumber: data.verseStart,
          verseKey: `${data.chapterId}:${data.verseStart}`,
          status: "a_renforcer",
        })
        .onConflictDoUpdate({
          target: [quranMemorization.userId, quranMemorization.verseKey],
          set: { status: "a_renforcer", updatedAt: new Date() },
        });
    }

    return inserted;
  });

  revalidateStudentPages();
  return { remark: toRecitationRemark(row) };
}

const idSchema = z.string().uuid();
const bodySchema = z.string().trim().min(1, "La remarque est vide.").max(2000);

export async function updateRemark(
  remarkId: string,
  body: string
): Promise<{ error?: string; remark?: RecitationRemark }> {
  await requireAdmin();

  const id = idSchema.safeParse(remarkId);
  const text = bodySchema.safeParse(body);
  if (!id.success) return { error: "Remarque introuvable." };
  if (!text.success) return { error: text.error.issues[0]?.message };

  const [row] = await db
    .update(recitationRemarks)
    .set({ body: text.data, updatedAt: new Date() })
    .where(eq(recitationRemarks.id, id.data))
    .returning();
  if (!row) return { error: "Remarque introuvable." };

  revalidateStudentPages();
  return { remark: toRecitationRemark(row) };
}

export async function setRemarkResolved(
  remarkId: string,
  resolved: boolean
): Promise<{ error?: string; remark?: RecitationRemark }> {
  await requireAdmin();

  const id = idSchema.safeParse(remarkId);
  if (!id.success) return { error: "Remarque introuvable." };

  const now = new Date();
  const [row] = await db
    .update(recitationRemarks)
    .set({ resolvedAt: resolved ? now : null, updatedAt: now })
    .where(eq(recitationRemarks.id, id.data))
    .returning();
  if (!row) return { error: "Remarque introuvable." };

  revalidateStudentPages();
  return { remark: toRecitationRemark(row) };
}

export async function deleteRemark(
  remarkId: string
): Promise<{ error?: string }> {
  await requireAdmin();

  const id = idSchema.safeParse(remarkId);
  if (!id.success) return { error: "Remarque introuvable." };

  await db.delete(recitationRemarks).where(eq(recitationRemarks.id, id.data));

  revalidateStudentPages();
  return {};
}
