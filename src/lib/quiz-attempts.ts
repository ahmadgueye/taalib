// Limite de tentatives d'un quiz, partagée par la soumission, la page du quiz
// et l'historique.

export type AttemptRules = {
  maxAttempts: number | null;
  hideCorrections: boolean;
};

// Tentatives restantes, ou null si le quiz est illimité.
export function attemptsLeft(
  maxAttempts: number | null,
  extra: number,
  used: number
) {
  if (maxAttempts === null) return null;
  return Math.max(0, maxAttempts + extra - used);
}

// La correction détaillée révèle les bonnes réponses : avec l'option, elle
// attend que l'étudiant ait réussi ou n'ait plus de tentative.
export function canSeeCorrections(
  rules: AttemptRules,
  { left, passed }: { left: number | null; passed: boolean }
) {
  if (!rules.hideCorrections || left === null) return true;
  return passed || left === 0;
}

export function isPassing(score: number, total: number, passingScore: number) {
  return total > 0 && (score / total) * 100 >= passingScore;
}

export type TentativeStatus = "corrigee" | "a_corriger";

type ScoredTentative = {
  score: number;
  totalPoints: number;
  status: TentativeStatus;
};

export function scorePercent(score: number, total: number) {
  return total > 0 ? (score / total) * 100 : 0;
}

// Une copie en attente de correction ne compte ni pour la réussite ni pour
// le meilleur score : sa note n'est pas encore connue.
export function isPassingTentative(t: ScoredTentative, passingScore: number) {
  return t.status === "corrigee" && isPassing(t.score, t.totalPoints, passingScore);
}

// Meilleure tentative corrigée (en %), ou null s'il n'y en a pas.
export function bestCorrected<T extends ScoredTentative>(tentatives: T[]) {
  let best: T | null = null;
  for (const t of tentatives) {
    if (t.status !== "corrigee") continue;
    if (
      !best ||
      scorePercent(t.score, t.totalPoints) >
        scorePercent(best.score, best.totalPoints)
    ) {
      best = t;
    }
  }
  return best;
}
