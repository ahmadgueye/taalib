import { attemptsLeft, isPassing } from "@/lib/quiz-attempts";
import { isTeacherGraded, type QuizFormat } from "@/lib/quiz-grading";

// Page /quiz : où en est l'étudiant avec chacun de ses quiz.
//   todo    : jamais tenté
//   retry   : raté, des tentatives restent (ou quiz illimité)
//   failed  : raté, plus aucune tentative
//   passed  : réussi (meilleur score ≥ seuil)
//   grading : copie envoyée, en attente de correction
//   teacher : évaluation orale pas encore réussie (passé hors plateforme)
export type QuizListStatus =
  | "todo"
  | "retry"
  | "failed"
  | "passed"
  | "grading"
  | "teacher";

export type QuizListFilter = "a-faire" | "reussis" | "echoues";

export const QUIZ_LIST_FILTERS: { value: QuizListFilter; label: string }[] = [
  { value: "a-faire", label: "À faire" },
  { value: "reussis", label: "Réussis" },
  { value: "echoues", label: "Échoués" },
];

export function parseQuizListFilter(value: string | undefined): QuizListFilter {
  return QUIZ_LIST_FILTERS.some((f) => f.value === value)
    ? (value as QuizListFilter)
    : "a-faire";
}

export function quizListStatus({
  passingScore,
  maxAttempts,
  extra,
  format = "ecrit",
  score,
}: {
  passingScore: number;
  maxAttempts: number | null;
  extra: number;
  format?: QuizFormat;
  // Meilleur score (tentatives corrigées) et nombre de tentatives, absent si
  // jamais tenté.
  score?: {
    bestScore: number;
    bestTotal: number;
    attemptsCount: number;
    correctedCount?: number;
    pendingCount?: number;
  };
}): { status: QuizListStatus; left: number | null } {
  const corrected = score?.correctedCount ?? score?.attemptsCount ?? 0;
  const passed =
    !!score &&
    corrected > 0 &&
    isPassing(score.bestScore, score.bestTotal, passingScore);
  // Évaluation orale : pas de tentative côté élève, l'admin note chaque session.
  if (isTeacherGraded(format)) {
    return { status: passed ? "passed" : "teacher", left: null };
  }
  const left = attemptsLeft(maxAttempts, extra, score?.attemptsCount ?? 0);
  if (!score) return { status: "todo", left };
  if (passed) return { status: "passed", left };
  if ((score.pendingCount ?? 0) > 0) return { status: "grading", left };
  return { status: left === 0 ? "failed" : "retry", left };
}

// « À faire » : tout ce que l'étudiant peut encore valider, les quiz jamais
// tentés d'abord, puis les évaluations orales à préparer, puis les copies en
// correction. « Échoués » : tout quiz raté, qu'il reste des tentatives ou
// non.
export function matchesQuizListFilter(
  status: QuizListStatus,
  filter: QuizListFilter,
) {
  switch (filter) {
    case "a-faire":
      return (
        status === "todo" ||
        status === "retry" ||
        status === "teacher" ||
        status === "grading"
      );
    case "reussis":
      return status === "passed";
    case "echoues":
      return status === "retry" || status === "failed";
  }
}

export function filterQuizList<T extends { status: QuizListStatus }>(
  items: T[],
  filter: QuizListFilter,
): T[] {
  const matching = items.filter((i) => matchesQuizListFilter(i.status, filter));
  if (filter !== "a-faire") return matching;
  // Tri stable : l'ordre du programme est gardé dans chaque groupe.
  const rank = (status: QuizListStatus) =>
    status === "todo" ? 0 : status === "grading" ? 2 : 1;
  return [0, 1, 2].flatMap((r) => matching.filter((i) => rank(i.status) === r));
}

// Pastille du menu : les quiz que l'étudiant peut passer maintenant sur la
// plateforme (jamais tentés ou à retenter). Une copie en correction ou un
// oral à préparer n'attend pas d'action dans l'app.
export function countPendingQuizzes(items: { status: QuizListStatus }[]) {
  return items.filter((i) => i.status === "todo" || i.status === "retry").length;
}
