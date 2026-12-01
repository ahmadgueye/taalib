import type { QuizCorrection } from "@/lib/db/queries/quiz-tentatives";

export type QuestionType =
  | "qcm"
  | "vrai_faux"
  | "reponse_libre"
  | "critere_oral";

export type QuizFormat = "ecrit" | "oral";

type GradedQuestion = {
  id: string;
  prompt: string;
  explanation: string | null;
  type: QuestionType;
  points: number;
  choix: { id: string; label: string; isCorrect: boolean }[];
};

// Corrigées à la soumission, sur les choix cochés.
export function isAutoGraded(type: QuestionType) {
  return type === "qcm" || type === "vrai_faux";
}

// Notées à la main par l'admin : une note sur le barème de la question.
export function isManuallyGraded(type: QuestionType) {
  return type === "reponse_libre" || type === "critere_oral";
}

export function isTeacherGraded(format: QuizFormat) {
  return format === "oral";
}

// Barème total d'un quiz : toutes les questions notées.
export function totalPoints(questions: { type: QuestionType; points: number }[]) {
  return roundPoints(
    questions
      .filter((q) => isAutoGraded(q.type) || isManuallyGraded(q.type))
      .reduce((sum, q) => sum + q.points, 0)
  );
}

// Les notes se donnent au demi-point : on arrondit pour éviter les
// 0,30000000000000004 des sommes en virgule flottante.
export function roundPoints(n: number) {
  return Math.round(n * 2) / 2;
}

export function isHalfPoint(n: number) {
  return Number.isFinite(n) && Math.round(n * 2) === n * 2;
}

// Une question est juste quand les choix cochés sont exactement les bonnes
// réponses : ni oubli ni choix en trop ; elle rapporte alors tout son barème.
// Les réponses libres sont gardées pour la correction de l'admin : `pending`
// dit qu'il en reste à noter, `score` ne compte que la partie automatique.
// Partagé entre la correction serveur (lib/actions/quiz-tentatives.ts) et
// l'aperçu du dashboard.
export function gradeQuestions(
  questions: GradedQuestion[],
  answers: Map<string, Set<string>>,
  texts: Map<string, string> = new Map()
): {
  score: number;
  total: number;
  pending: boolean;
  corrections: QuizCorrection[];
} {
  let score = 0;
  let pending = false;
  const corrections: QuizCorrection[] = [];

  for (const question of questions) {
    const base = {
      questionId: question.id,
      prompt: question.prompt,
      explanation: question.explanation,
      type: question.type,
      points: question.points,
    };

    if (!isAutoGraded(question.type)) {
      if (question.type === "reponse_libre") pending = true;
      corrections.push({
        ...base,
        selectedChoixIds: [],
        choix: [],
        answer: texts.get(question.id)?.trim() || null,
        awardedPoints: null,
        comment: null,
      });
      continue;
    }

    const selected = answers.get(question.id) ?? new Set<string>();
    const correctIds = new Set(
      question.choix.filter((c) => c.isCorrect).map((c) => c.id)
    );
    const isCorrect =
      selected.size === correctIds.size &&
      [...selected].every((id) => correctIds.has(id));
    if (isCorrect) score += question.points;

    corrections.push({
      ...base,
      selectedChoixIds: [...selected],
      choix: question.choix.map((c) => ({
        id: c.id,
        label: c.label,
        isCorrect: c.isCorrect,
      })),
      answer: null,
      awardedPoints: isCorrect ? question.points : 0,
      comment: null,
    });
  }

  return {
    score: roundPoints(score),
    total: totalPoints(questions),
    pending,
    corrections,
  };
}

// « 7,5 » : les points au demi-point, à la française.
export function formatPoints(n: number) {
  return n.toLocaleString("fr-FR", { maximumFractionDigits: 1 });
}

// « 7,5/10 »
export function formatScore(score: number, total: number) {
  return `${formatPoints(score)}/${formatPoints(total)}`;
}

// Nom du format, dans l'éditeur et côté élève.
export function formatLabel(format: QuizFormat) {
  return format === "oral" ? "Évaluation orale" : "Contrôle des connaissances";
}
