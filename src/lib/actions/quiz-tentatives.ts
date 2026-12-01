"use server";

import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";

import { getContentAccess } from "@/lib/auth/content-access";
import { getCurrentProfile } from "@/lib/auth/get-session";
import { canSeeQuiz } from "@/lib/content-access";
import { db } from "@/lib/db";
import { syncCertificates } from "@/lib/db/queries/certificates";
import {
  quiz,
  quizQuestions,
  quizReponses,
  quizReponsesNotees,
  quizTentatives,
} from "@/lib/db/schema";
import {
  getAttemptStatus,
  type QuizCorrection,
} from "@/lib/db/queries/quiz-tentatives";
import { canSeeCorrections, isPassing } from "@/lib/quiz-attempts";
import { gradeQuestions, isTeacherGraded } from "@/lib/quiz-grading";

const submitSchema = z.object({
  quizId: z.string().uuid(),
  answers: z.array(
    z.object({
      questionId: z.string().uuid(),
      choixIds: z.array(z.string().uuid()),
      // Réponse libre (corrigée par l'enseignant).
      text: z.string().max(10000).optional(),
    })
  ),
});

export type SubmitQuizResult =
  | { error: string }
  | {
      tentativeId: string;
      score: number;
      total: number;
      // La copie a des réponses libres : la note viendra de l'enseignant ;
      // `score` ne compte que la partie corrigée automatiquement.
      pending: boolean;
      // Vide si la correction est masquée (voir canSeeCorrections).
      corrections: QuizCorrection[];
      showCorrections: boolean;
      // null : quiz illimité.
      attemptsLeft: number | null;
      // Le quiz est réussi (par cette tentative ou une précédente) : les
      // tentatives restantes ne concernent plus l'étudiant.
      passed: boolean;
      // Cette tentative atteint le seuil de réussite (en %).
      attemptPassed: boolean;
      passingScore: number;
    };

const NO_ATTEMPT_LEFT = "Tu as utilisé toutes tes tentatives pour ce quiz.";
const COPY_PENDING =
  "Ta copie précédente est en cours de correction : attends ta note avant de recommencer.";

// La correction ne fait jamais confiance au client : on recharge les
// `isCorrect` réels depuis la base à partir des questions du quiz, jamais
// depuis le payload soumis, avant de calculer le score.
export async function submitQuizAttempt(
  quizId: string,
  answers: { questionId: string; choixIds: string[]; text?: string }[]
): Promise<SubmitQuizResult> {
  const profile = await getCurrentProfile();
  if (!profile) {
    return { error: "Connecte-toi pour passer ce quiz." };
  }

  const parsed = submitSchema.safeParse({ quizId, answers });
  if (!parsed.success) {
    return { error: "Réponses invalides." };
  }

  // Un quiz en brouillon n'est jamais visible côté public : on refuse aussi
  // sa soumission, sinon la correction en révélerait les bonnes réponses.
  const publishedQuiz = await db.query.quiz.findFirst({
    columns: {
      id: true,
      passingScore: true,
      maxAttempts: true,
      hideCorrections: true,
      format: true,
    },
    where: and(eq(quiz.id, parsed.data.quizId), eq(quiz.status, "published")),
  });
  // Idem pour un quiz pas encore débloqué pour la classe de l'étudiant.
  const access = await getContentAccess();
  if (!publishedQuiz || !canSeeQuiz(access, publishedQuiz.id)) {
    return { error: "Quiz introuvable." };
  }
  // Une évaluation orale se passe hors plateforme : seul l'admin le note.
  if (isTeacherGraded(publishedQuiz.format)) {
    return { error: "Cette évaluation se passe avec ton enseignant." };
  }

  const questions = await db.query.quizQuestions.findMany({
    where: eq(quizQuestions.quizId, parsed.data.quizId),
    orderBy: [asc(quizQuestions.orderIndex)],
    with: {
      choix: { orderBy: (choix, { asc }) => [asc(choix.orderIndex)] },
    },
  });
  if (questions.length === 0) {
    return { error: "Ce quiz n'a aucune question." };
  }

  const answersByQuestion = new Map(
    parsed.data.answers.map((a) => [a.questionId, new Set(a.choixIds)])
  );
  const textsByQuestion = new Map(
    parsed.data.answers
      .filter((a) => a.text !== undefined)
      .map((a) => [a.questionId, a.text!])
  );

  const { score, total, pending, corrections } = gradeQuestions(
    questions,
    answersByQuestion,
    textsByQuestion
  );
  // Une ligne par réponse libre, même vide : l'admin la note (0 si rien).
  const freeRows = corrections
    .filter((c) => c.type === "reponse_libre")
    .map((c) => ({ questionId: c.questionId, answer: c.answer }));
  const rowsToInsert = corrections.flatMap((c) =>
    c.selectedChoixIds.map((choixId) => ({
      questionId: c.questionId,
      choixId,
    }))
  );

  // Les choix soumis mais inconnus du quiz (id trafiqué) sont ignorés
  // silencieusement plutôt que de planter la tentative — ils ne pourront de
  // toute façon jamais rendre une question juste (voir gradeQuestions).
  const validChoixIds = new Set(
    questions.flatMap((q) => q.choix.map((c) => c.id))
  );
  const safeRows = rowsToInsert.filter((r) => validChoixIds.has(r.choixId));

  const saved = await db.transaction(async (tx) => {
    // Deux soumissions simultanées du même étudiant passent l'une après
    // l'autre : la limite est comptée avant chaque enregistrement.
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`${profile.id}:${publishedQuiz.id}`}))`
    );
    const status = await getAttemptStatus(publishedQuiz, profile.id, tx);
    if (status.pending) return { error: COPY_PENDING } as const;
    if (status.left === 0) return { error: NO_ATTEMPT_LEFT } as const;

    const [tentative] = await tx
      .insert(quizTentatives)
      .values({
        quizId: parsed.data.quizId,
        userId: profile.id,
        score,
        totalPoints: total,
        status: pending ? "a_corriger" : "corrigee",
      })
      .returning({ id: quizTentatives.id });

    if (freeRows.length > 0) {
      await tx.insert(quizReponsesNotees).values(
        freeRows.map((r) => ({
          tentativeId: tentative.id,
          questionId: r.questionId,
          answer: r.answer,
        }))
      );
    }

    if (safeRows.length > 0) {
      await tx.insert(quizReponses).values(
        safeRows.map((r) => ({
          tentativeId: tentative.id,
          questionId: r.questionId,
          choixId: r.choixId,
        }))
      );
    }

    return { tentativeId: tentative.id, status, error: null };
  });
  if (saved.error !== null) return { error: saved.error };

  const { status } = saved;
  const attemptsLeft = status.left === null ? null : status.left - 1;
  // Une copie en attente n'est ni réussie ni ratée tant qu'elle n'est pas
  // corrigée, et sa correction (le corrigé des réponses libres) attend.
  const passedNow = !pending && isPassing(score, total, publishedQuiz.passingScore);
  const showCorrections =
    !pending &&
    canSeeCorrections(publishedQuiz, {
      left: attemptsLeft,
      passed: status.passed || passedNow,
    });
  // Un premier quiz réussi peut terminer la thématique.
  if (passedNow && !status.passed) {
    await syncCertificates(profile.id, access);
  }

  return {
    tentativeId: saved.tentativeId,
    score,
    total,
    pending,
    corrections: showCorrections ? corrections : [],
    showCorrections,
    attemptsLeft,
    passed: status.passed || passedNow,
    attemptPassed: passedNow,
    passingScore: publishedQuiz.passingScore,
  };
}
