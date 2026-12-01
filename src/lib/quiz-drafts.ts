// Forme des questions dans l'éditeur de quiz du dashboard. `id` est celui de
// la base (absent pour un élément pas encore enregistré) : il permet de
// mettre à jour les questions en place sans perdre les réponses des élèves.
// `key` est une clé locale stable, pour React et pour l'aperçu.
import type { QuestionType } from "@/lib/quiz-grading";

export type { QuestionType };

export type ChoixDraft = {
  id?: string;
  key: string;
  label: string;
  isCorrect: boolean;
};

export type QuestionDraft = {
  id?: string;
  key: string;
  prompt: string;
  type: QuestionType;
  explanation: string;
  // Critère d'oral : questions privées de l'admin.
  preparation: string;
  // Barème : 1 pour un QCM ou un Vrai/Faux, au demi-point sinon.
  points: number;
  choix: ChoixDraft[];
};

export function toQuestionDrafts(
  questions: {
    id: string;
    prompt: string;
    type: QuestionType;
    explanation: string | null;
    preparation: string | null;
    points: number;
    choix: { id: string; label: string; isCorrect: boolean }[];
  }[]
): QuestionDraft[] {
  return questions.map((q) => ({
    id: q.id,
    key: q.id,
    prompt: q.prompt,
    type: q.type,
    explanation: q.explanation ?? "",
    preparation: q.preparation ?? "",
    points: q.points,
    choix: q.choix.map((c) => ({
      id: c.id,
      key: c.id,
      label: c.label,
      isCorrect: c.isCorrect,
    })),
  }));
}
