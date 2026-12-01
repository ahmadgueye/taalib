"use server";

import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireAdmin } from "@/lib/auth/get-session";
import { canSeeQuiz } from "@/lib/content-access";
import { db } from "@/lib/db";
import { syncCertificatesForStudent } from "@/lib/db/queries/certificates";
import { getStudentAccess } from "@/lib/db/queries/content-access";
import {
  quiz,
  quizQuestions,
  quizReponsesNotees,
  quizTentatives,
} from "@/lib/db/schema";
import {
  isHalfPoint,
  isTeacherGraded,
  roundPoints,
  totalPoints,
} from "@/lib/quiz-grading";

export type GradeResult = { error: string } | { score: number; total: number };

const comment = z
  .string()
  .trim()
  .max(5000)
  .optional()
  .transform((c) => c || null);

const gradeSchema = z.object({
  questionId: z.string().uuid(),
  points: z.number(),
  comment,
});

const gradeCopySchema = z.object({
  tentativeId: z.string().uuid(),
  grades: z.array(gradeSchema),
  comment,
});

const oralSchema = z.object({
  quizId: z.string().uuid(),
  userId: z.string().uuid(),
  // Une note par critère de la grille.
  grades: z.array(gradeSchema),
  comment,
});

// Une note par question attendue, entre 0 et son barème, au demi-point.
// null si tout va bien.
function checkGrades(
  expected: { id: string; prompt: string; points: number }[],
  grades: { questionId: string; points: number }[]
) {
  const byId = new Map(grades.map((g) => [g.questionId, g.points]));
  for (const [index, q] of expected.entries()) {
    const points = byId.get(q.id);
    if (points === undefined || !Number.isFinite(points)) {
      return `Note manquante : ${q.prompt || `élément ${index + 1}`}.`;
    }
    if (points < 0 || points > q.points || !isHalfPoint(points)) {
      return `« ${q.prompt} » se note entre 0 et ${q.points}, au demi-point.`;
    }
  }
  return null;
}

function revalidateGrading(quizId: string) {
  revalidatePath("/dashboard/corrections");
  revalidatePath("/dashboard");
  revalidatePath(`/dashboard/quiz/${quizId}/soumissions`);
  revalidatePath("/dashboard/classes/[id]", "page");
  revalidatePath("/dashboard/classes/[id]/etudiants/[userId]", "page");
  revalidatePath("/dashboard/classes/[id]/quiz/[quizId]", "page");
  revalidatePath(`/quiz/${quizId}`);
  revalidatePath("/quiz");
}

// Corrige une copie : les réponses libres reçoivent leur note, la tentative
// passe `corrigee` avec la note complète (partie automatique + réponses
// libres), puis le certificat part si c'était la dernière évaluation de la
// thématique.
export async function gradeCopy(input: {
  tentativeId: string;
  grades: { questionId: string; points: number; comment?: string }[];
  comment?: string;
}): Promise<GradeResult> {
  const profile = await requireAdmin();
  const parsed = gradeCopySchema.safeParse(input);
  if (!parsed.success) return { error: "Notes invalides." };
  const { tentativeId, grades } = parsed.data;

  const tentative = await db.query.quizTentatives.findFirst({
    where: eq(quizTentatives.id, tentativeId),
    columns: { id: true, quizId: true, userId: true, status: true, score: true },
  });
  if (!tentative) return { error: "Copie introuvable." };

  const questions = await db.query.quizQuestions.findMany({
    where: eq(quizQuestions.quizId, tentative.quizId),
    columns: { id: true, prompt: true, type: true, points: true },
  });
  const free = questions.filter((q) => q.type === "reponse_libre");
  const error = checkGrades(free, grades);
  if (error) return { error };

  const freeIds = new Set(free.map((q) => q.id));
  const kept = grades.filter((g) => freeIds.has(g.questionId));

  const result = await db.transaction(async (tx) => {
    // Deux corrections simultanées de la même copie passent l'une après
    // l'autre ; la seconde trouve la copie déjà corrigée.
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`copie:${tentativeId}`}))`
    );
    const [current] = await tx
      .select({ status: quizTentatives.status, score: quizTentatives.score })
      .from(quizTentatives)
      .where(eq(quizTentatives.id, tentativeId));
    if (!current || current.status !== "a_corriger") {
      return { error: "Cette copie est déjà corrigée.", score: 0 };
    }

    for (const g of kept) {
      await tx
        .insert(quizReponsesNotees)
        .values({
          tentativeId,
          questionId: g.questionId,
          points: g.points,
          comment: g.comment,
        })
        .onConflictDoUpdate({
          target: [quizReponsesNotees.tentativeId, quizReponsesNotees.questionId],
          set: { points: g.points, comment: g.comment },
        });
    }

    // `score` ne comptait jusqu'ici que la partie automatique.
    const score = roundPoints(
      current.score + kept.reduce((sum, g) => sum + g.points, 0)
    );
    await tx
      .update(quizTentatives)
      .set({
        score,
        status: "corrigee",
        comment: parsed.data.comment,
        gradedBy: profile.id,
        gradedAt: new Date(),
      })
      .where(eq(quizTentatives.id, tentativeId));
    return { error: null, score };
  });
  if (result.error !== null) return { error: result.error };

  await syncCertificatesForStudent(tentative.userId);
  revalidateGrading(tentative.quizId);
  revalidatePath(`/dashboard/corrections/${tentativeId}`);
  return { score: result.score, total: totalPoints(questions) };
}

// Enregistre une session d'évaluation orale notée par l'admin : une
// tentative corrigée et une note par critère de la grille. Repasser l'oral = une nouvelle session.
export async function recordOralSession(input: {
  quizId: string;
  userId: string;
  grades: { questionId: string; points: number; comment?: string }[];
  comment?: string;
}): Promise<GradeResult> {
  const profile = await requireAdmin();
  const parsed = oralSchema.safeParse(input);
  if (!parsed.success) return { error: "Notes invalides." };
  const { quizId, userId, grades } = parsed.data;

  const found = await db.query.quiz.findFirst({
    where: and(eq(quiz.id, quizId), eq(quiz.status, "published")),
    columns: { id: true, format: true },
    with: {
      questions: {
        columns: { id: true, prompt: true, type: true, points: true },
      },
    },
  });
  if (!found || !isTeacherGraded(found.format)) {
    return { error: "Évaluation introuvable." };
  }
  // L'élève doit voir l'évaluation (débloquée pour l'une de ses classes).
  const access = await getStudentAccess(userId);
  if (!canSeeQuiz(access, quizId)) {
    return { error: "Cette évaluation n'est pas ouverte pour cet élève." };
  }

  const criteria = found.questions.filter((q) => q.type === "critere_oral");
  const error = checkGrades(criteria, grades);
  if (error) return { error };

  const criteriaIds = new Set(criteria.map((q) => q.id));
  const kept = grades.filter((g) => criteriaIds.has(g.questionId));
  const score = roundPoints(kept.reduce((sum, g) => sum + g.points, 0));
  const total = totalPoints(criteria);

  await db.transaction(async (tx) => {
    const [session] = await tx
      .insert(quizTentatives)
      .values({
        quizId,
        userId,
        score,
        totalPoints: total,
        status: "corrigee",
        comment: parsed.data.comment,
        gradedBy: profile.id,
        gradedAt: new Date(),
      })
      .returning({ id: quizTentatives.id });

    if (kept.length > 0) {
      await tx.insert(quizReponsesNotees).values(
        kept.map((g) => ({
          tentativeId: session.id,
          questionId: g.questionId,
          points: g.points,
          comment: g.comment,
        }))
      );
    }
  });

  await syncCertificatesForStudent(userId);
  revalidateGrading(quizId);
  return { score, total };
}
