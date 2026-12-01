import { asc, eq, inArray } from "drizzle-orm";

import { canSeeThematique, type ContentAccess } from "@/lib/content-access";
import { db } from "@/lib/db";
import { getUnlockDates } from "@/lib/db/queries/content-access";
import { getCompletedRessourceIds } from "@/lib/db/queries/progress";
import { getQuizScores } from "@/lib/db/queries/quiz-tentatives";
import { isPassing } from "@/lib/quiz-attempts";
import {
  classCours,
  classMembers,
  cours,
  quiz,
  ressources,
  thematiques,
} from "@/lib/db/schema";

// Un élément débloqué depuis moins longtemps, et pas encore fait, est
// signalé « Nouveau » : l'enseignant ouvre en général une ressource par
// semaine.
export const NEW_FOR_DAYS = 7;

// "upcoming" : rien de la thématique n'est encore débloqué pour la classe.
export type RoadmapStepState = "completed" | "active" | "upcoming";

export type RoadmapStep = {
  thematique: {
    id: string;
    slug: string;
    title: string;
    description: string | null;
  };
  state: RoadmapStepState;
  // Toutes les leçons publiées de la thématique, débloquées ou non :
  // l'étudiant voit ce qu'il a fait et ce qui lui reste.
  ressourceProgress: { completed: number; total: number };
  // Quiz publiés de la thématique, débloqués ou non, et combien sont réussis.
  quizCount: number;
  quizPassed: number;
  // Leçons et quiz récemment débloqués et pas encore faits.
  newCount: number;
};

export type RoadmapCours = {
  id: string;
  slug: string;
  title: string;
  steps: RoadmapStep[];
};

// Une leçon débloquée et non lue, ou un quiz débloqué et non réussi.
export type RoadmapTodo = {
  kind: "ressource" | "quiz";
  id: string;
  coursId: string;
  title: string;
  coursTitle: string;
  thematiqueId: string;
  thematiqueSlug: string;
  thematiqueTitle: string;
  isNew: boolean;
};

export type StudentRoadmap = {
  cours: RoadmapCours[];
  // Tout ce que l'étudiant a à faire, dans l'ordre de la feuille de route
  // (plusieurs cours peuvent avancer en parallèle) ; vide si tout est fait.
  todo: RoadmapTodo[];
};

// Feuille de route d'un étudiant, générée à partir de ses classes : leurs
// cours dans l'ordre choisi sur la page de la classe, puis les thématiques de
// chaque cours dans l'ordre du dashboard.
//
// Une étape est « terminée » quand tout son contenu publié est débloqué, que
// toutes ses leçons sont lues et tous ses quiz réussis (meilleur score ≥
// seuil) ; « en cours » dès qu'un élément est débloqué ; « à venir » sinon.
// Un cours qui ne vient que de classes terminées (ancien élève) n'a plus rien
// à venir : il ne garde que ses étapes débloquées, et disparaît s'il n'en a
// aucune.
export async function getStudentRoadmap(
  userId: string,
  access: ContentAccess,
  now = new Date()
): Promise<StudentRoadmap> {
  const rows = await db
    .select({ coursId: classCours.coursId, leftAt: classMembers.leftAt })
    .from(classCours)
    .innerJoin(classMembers, eq(classMembers.classId, classCours.classId))
    .where(eq(classMembers.userId, userId))
    .orderBy(asc(classMembers.joinedAt), asc(classCours.orderIndex));
  // Un cours suivi par deux classes de l'étudiant n'apparaît qu'une fois.
  const coursIds = [...new Set(rows.map((r) => r.coursId))];
  if (coursIds.length === 0) return { cours: [], todo: [] };
  const activeCoursIds = new Set(
    rows.filter((r) => r.leftAt === null).map((r) => r.coursId)
  );

  const coursList = await db.query.cours.findMany({
    where: inArray(cours.id, coursIds),
    with: {
      thematiques: {
        orderBy: [asc(thematiques.orderIndex), asc(thematiques.title)],
        with: {
          ressources: {
            where: eq(ressources.status, "published"),
            orderBy: [asc(ressources.orderIndex), asc(ressources.title)],
            columns: { id: true, title: true },
          },
          quiz: {
            where: eq(quiz.status, "published"),
            orderBy: [asc(quiz.orderIndex), asc(quiz.createdAt)],
            columns: { id: true, title: true, passingScore: true },
          },
        },
      },
    },
  });

  const allThematiques = coursList.flatMap((c) => c.thematiques);
  const [completedIds, scores, unlockDates] = await Promise.all([
    getCompletedRessourceIds(
      userId,
      allThematiques.flatMap((t) => t.ressources.map((r) => r.id))
    ),
    getQuizScores(
      userId,
      allThematiques.flatMap((t) => t.quiz.map((q) => q.id))
    ),
    getUnlockDates(userId),
  ]);

  const canSee = (id: string) =>
    access.all || access.ressourceIds.has(id) || access.quizIds.has(id);
  const isPassed = (q: { id: string; passingScore: number }) => {
    const s = scores.get(q.id);
    // Seules les tentatives corrigées comptent : une copie en attente ou un
    // oral pas encore noté laisse l'étape en cours.
    return (
      s !== undefined &&
      s.correctedCount > 0 &&
      isPassing(s.bestScore, s.bestTotal, q.passingScore)
    );
  };
  const newSince = now.getTime() - NEW_FOR_DAYS * 24 * 60 * 60 * 1000;
  const isRecent = (id: string) =>
    (unlockDates.get(id)?.getTime() ?? 0) > newSince;

  function stepFor(t: (typeof allThematiques)[number]): RoadmapStep {
    const completed = t.ressources.filter((r) => completedIds.has(r.id)).length;
    const allUnlocked =
      t.ressources.every((r) => canSee(r.id)) && t.quiz.every((q) => canSee(q.id));
    const quizzesPassed = t.quiz.every(isPassed);

    const state: RoadmapStepState = !canSeeThematique(access, t.id)
      ? "upcoming"
      : allUnlocked && completed === t.ressources.length && quizzesPassed
        ? "completed"
        : "active";

    const newCount =
      t.ressources.filter((r) => isRecent(r.id) && !completedIds.has(r.id))
        .length + t.quiz.filter((q) => isRecent(q.id) && !isPassed(q)).length;

    return {
      thematique: {
        id: t.id,
        slug: t.slug,
        title: t.title,
        description: t.description,
      },
      state,
      ressourceProgress: { completed, total: t.ressources.length },
      quizCount: t.quiz.length,
      quizPassed: t.quiz.filter(isPassed).length,
      newCount,
    };
  }

  const byId = new Map(coursList.map((c) => [c.id, c]));
  const ordered = coursIds
    .map((id) => byId.get(id))
    .filter((c) => c !== undefined);

  // Les quiz d'une thématique n'y figurent qu'une fois ses leçons ouvertes
  // toutes lues : l'étudiant n'est pas prêt à les passer avant.
  const todo: RoadmapTodo[] = [];
  for (const c of ordered) {
    for (const t of c.thematiques) {
      const unread = t.ressources.filter(
        (r) => canSee(r.id) && !completedIds.has(r.id)
      );
      const exams =
        unread.length > 0
          ? []
          : t.quiz.filter((q) => canSee(q.id) && !isPassed(q));
      const items = [
        ...unread.map((r) => ({ kind: "ressource" as const, item: r })),
        ...exams.map((q) => ({ kind: "quiz" as const, item: q })),
      ];
      for (const { kind, item } of items) {
        todo.push({
          kind,
          id: item.id,
          coursId: c.id,
          title: item.title,
          coursTitle: c.title,
          thematiqueId: t.id,
          thematiqueSlug: t.slug,
          thematiqueTitle: t.title,
          isNew: isRecent(item.id),
        });
      }
    }
  }

  return {
    cours: ordered
      .map((c) => {
        const steps = c.thematiques.map(stepFor);
        return {
          id: c.id,
          slug: c.slug,
          title: c.title,
          steps: activeCoursIds.has(c.id)
            ? steps
            : steps.filter((s) => s.state !== "upcoming"),
        };
      })
      .filter((c) => activeCoursIds.has(c.id) || c.steps.length > 0),
    todo,
  };
}

// L'étudiant reprend dans le cours de sa dernière leçon lue, sinon au début
// de sa feuille de route.
export function pickResume(todo: RoadmapTodo[], lastCoursId: string | null) {
  return todo.find((t) => t.coursId === lastCoursId) ?? todo[0] ?? null;
}

export function todoHref(item: RoadmapTodo) {
  return item.kind === "quiz" ? `/quiz/${item.id}` : `/ressources/${item.id}`;
}
