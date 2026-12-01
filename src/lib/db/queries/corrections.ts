import { and, asc, count, desc, eq, inArray, isNull } from "drizzle-orm";

import { db } from "@/lib/db";
import {
  classes,
  classMembers,
  profiles,
  quiz,
  quizQuestions,
  quizTentatives,
  thematiques,
} from "@/lib/db/schema";

// Copies à corriger (tentatives `a_corriger`), les plus anciennes d'abord :
// c'est la file de correction de l'admin. Chaque copie porte les classes
// actives de l'élève, pour filtrer.
export async function getPendingCopies() {
  const rows = await db
    .select({
      id: quizTentatives.id,
      completedAt: quizTentatives.completedAt,
      userId: quizTentatives.userId,
      studentName: profiles.fullName,
      studentEmail: profiles.email,
      quizId: quiz.id,
      quizTitle: quiz.title,
      thematiqueTitle: thematiques.title,
    })
    .from(quizTentatives)
    .innerJoin(profiles, eq(profiles.id, quizTentatives.userId))
    .innerJoin(quiz, eq(quiz.id, quizTentatives.quizId))
    .innerJoin(thematiques, eq(thematiques.id, quiz.thematiqueId))
    .where(eq(quizTentatives.status, "a_corriger"))
    .orderBy(asc(quizTentatives.completedAt));

  const userIds = [...new Set(rows.map((r) => r.userId))];
  const memberships =
    userIds.length === 0
      ? []
      : await db
          .select({
            userId: classMembers.userId,
            classId: classes.id,
            className: classes.name,
          })
          .from(classMembers)
          .innerJoin(classes, eq(classes.id, classMembers.classId))
          .where(
            and(
              inArray(classMembers.userId, userIds),
              isNull(classMembers.leftAt)
            )
          );

  return rows.map((r) => ({
    ...r,
    classes: memberships
      .filter((m) => m.userId === r.userId)
      .map((m) => ({ id: m.classId, name: m.className })),
  }));
}

export type PendingCopy = Awaited<ReturnType<typeof getPendingCopies>>[number];

// Pastille de la sidebar.
export async function countPendingCopies() {
  const [row] = await db
    .select({ n: count() })
    .from(quizTentatives)
    .where(eq(quizTentatives.status, "a_corriger"));
  return row?.n ?? 0;
}

// Une copie avec tout ce qu'il faut pour la corriger : questions (corrigé
// compris), choix cochés, réponses libres et notes déjà données.
export async function getCopyForGrading(tentativeId: string) {
  const tentative = await db.query.quizTentatives.findFirst({
    where: eq(quizTentatives.id, tentativeId),
    with: {
      quiz: { with: { thematique: { columns: { title: true } } } },
      user: { columns: { id: true, fullName: true, email: true } },
      reponses: true,
      reponsesNotees: true,
    },
  });
  if (!tentative) return null;

  const questions = await db.query.quizQuestions.findMany({
    where: eq(quizQuestions.quizId, tentative.quizId),
    orderBy: [asc(quizQuestions.orderIndex)],
    with: {
      choix: { orderBy: (choix, { asc }) => [asc(choix.orderIndex)] },
    },
  });

  return { tentative, questions };
}

// Une évaluation orale pour un élève : la grille et ses questions, et ses
// sessions déjà notées (les plus récentes d'abord).
export async function getOralForStudent(quizId: string, userId: string) {
  const [found, student, sessions] = await Promise.all([
    db.query.quiz.findFirst({
      where: eq(quiz.id, quizId),
      with: {
        thematique: { columns: { title: true } },
        questions: { orderBy: [asc(quizQuestions.orderIndex)] },
      },
    }),
    db.query.profiles.findFirst({
      where: eq(profiles.id, userId),
      columns: { id: true, fullName: true, email: true },
    }),
    db.query.quizTentatives.findMany({
      where: and(
        eq(quizTentatives.quizId, quizId),
        eq(quizTentatives.userId, userId)
      ),
      orderBy: [desc(quizTentatives.completedAt)],
      with: { reponsesNotees: true },
    }),
  ]);
  if (!found || !student) return null;
  return { quiz: found, student, sessions };
}

// Copies d'un élève en attente de correction (bloc « À traiter » de sa fiche).
export async function getPendingCopiesForUser(userId: string) {
  return db
    .select({
      id: quizTentatives.id,
      quizId: quizTentatives.quizId,
      completedAt: quizTentatives.completedAt,
    })
    .from(quizTentatives)
    .where(
      and(
        eq(quizTentatives.userId, userId),
        eq(quizTentatives.status, "a_corriger")
      )
    )
    .orderBy(asc(quizTentatives.completedAt));
}
