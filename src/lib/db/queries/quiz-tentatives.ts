import { and, asc, desc, eq, inArray } from "drizzle-orm";

import { db } from "@/lib/db";
import {
  quizExtraAttempts,
  quizQuestions,
  quizReponses,
  quizReponsesNotees,
  quizTentatives,
} from "@/lib/db/schema";
import {
  attemptsLeft,
  canSeeCorrections,
  isPassingTentative,
  scorePercent,
  type AttemptRules,
} from "@/lib/quiz-attempts";
import { isAutoGraded, type QuestionType } from "@/lib/quiz-grading";

// Meilleur score sur les seules tentatives corrigées : une copie en attente
// compte comme tentative (`attemptsCount`, `pendingCount`) mais pas encore
// comme note. Sans tentative corrigée, `bestScore` vaut 0 et `corrected` 0.
export type QuizScore = {
  lastScore: number;
  lastTotal: number;
  bestScore: number;
  bestTotal: number;
  attemptsCount: number;
  correctedCount: number;
  pendingCount: number;
};

export type QuizCorrection = {
  questionId: string;
  prompt: string;
  explanation: string | null;
  type: QuestionType;
  points: number;
  selectedChoixIds: string[];
  choix: { id: string; label: string; isCorrect: boolean }[];
  // Réponse libre de l'élève (null pour un QCM ou un critère).
  answer: string | null;
  // Points obtenus ; null tant que l'admin n'a pas noté.
  awardedPoints: number | null;
  comment: string | null;
};

type ScoreRow = {
  score: number;
  totalPoints: number;
  status: "corrigee" | "a_corriger";
};

// Résumé des tentatives d'un étudiant sur un quiz, du plus récent au plus
// ancien.
export function summarizeAttempts(rows: ScoreRow[]): QuizScore {
  const summary: QuizScore = {
    lastScore: rows[0]?.score ?? 0,
    lastTotal: rows[0]?.totalPoints ?? 0,
    bestScore: 0,
    bestTotal: rows[0]?.totalPoints ?? 0,
    attemptsCount: rows.length,
    correctedCount: 0,
    pendingCount: 0,
  };
  for (const row of rows) {
    if (row.status === "a_corriger") {
      summary.pendingCount += 1;
      continue;
    }
    if (
      summary.correctedCount === 0 ||
      scorePercent(row.score, row.totalPoints) >
        scorePercent(summary.bestScore, summary.bestTotal)
    ) {
      summary.bestScore = row.score;
      summary.bestTotal = row.totalPoints;
    }
    summary.correctedCount += 1;
  }
  return summary;
}

// Par quiz ; `rows` du plus récent au plus ancien.
export function summarizeScores(rows: (ScoreRow & { quizId: string })[]) {
  const byQuiz = new Map<string, ScoreRow[]>();
  for (const row of rows) {
    const list = byQuiz.get(row.quizId) ?? [];
    list.push(row);
    byQuiz.set(row.quizId, list);
  }
  return new Map(
    [...byQuiz].map(([quizId, list]) => [quizId, summarizeAttempts(list)])
  );
}

export async function getQuizScores(userId: string, quizIds: string[]) {
  if (quizIds.length === 0) return new Map<string, QuizScore>();

  const rows = await db.query.quizTentatives.findMany({
    where: and(
      eq(quizTentatives.userId, userId),
      inArray(quizTentatives.quizId, quizIds)
    ),
    orderBy: [desc(quizTentatives.completedAt)],
  });

  return summarizeScores(rows);
}

type Executor = Pick<typeof db, "select" | "query">;

// Où en est un étudiant avec un quiz : tentatives utilisées et restantes,
// réussite, et s'il peut voir la correction détaillée. `exec` : une
// transaction, pour compter au moment d'enregistrer une tentative.
export async function getAttemptStatus(
  quiz: AttemptRules & { id: string; passingScore: number },
  userId: string,
  exec: Executor = db
) {
  const [tentatives, extraRow] = await Promise.all([
    exec
      .select({
        score: quizTentatives.score,
        totalPoints: quizTentatives.totalPoints,
        status: quizTentatives.status,
      })
      .from(quizTentatives)
      .where(
        and(eq(quizTentatives.quizId, quiz.id), eq(quizTentatives.userId, userId))
      ),
    exec.query.quizExtraAttempts.findFirst({
      where: and(
        eq(quizExtraAttempts.quizId, quiz.id),
        eq(quizExtraAttempts.userId, userId)
      ),
    }),
  ]);
  const used = tentatives.length;
  const extra = extraRow?.extra ?? 0;
  const left = attemptsLeft(quiz.maxAttempts, extra, used);
  const passed = tentatives.some((t) =>
    isPassingTentative(t, quiz.passingScore)
  );
  // Une copie attend la correction : pas de nouvelle tentative d'ici là.
  const pending = tentatives.some((t) => t.status === "a_corriger");
  return {
    used,
    extra,
    left,
    passed,
    pending,
    showCorrections: canSeeCorrections(quiz, { left, passed }),
  };
}

export type AttemptStatus = Awaited<ReturnType<typeof getAttemptStatus>>;

export async function getTentativesForQuiz(quizId: string, userId: string) {
  return db.query.quizTentatives.findMany({
    where: and(
      eq(quizTentatives.quizId, quizId),
      eq(quizTentatives.userId, userId)
    ),
    orderBy: [desc(quizTentatives.completedAt)],
  });
}

export async function getQuizAttemptsSummary(userId: string) {
  const rows = await db.query.quizTentatives.findMany({
    where: eq(quizTentatives.userId, userId),
    orderBy: [desc(quizTentatives.completedAt)],
    with: {
      quiz: { with: { thematique: true } },
    },
  });

  const scores = summarizeScores(rows);
  const byQuizId = new Map<
    string,
    QuizScore & {
      quiz: (typeof rows)[number]["quiz"];
      lastCompletedAt: Date;
    }
  >();
  for (const row of rows) {
    if (byQuizId.has(row.quizId)) continue;
    byQuizId.set(row.quizId, {
      ...scores.get(row.quizId)!,
      quiz: row.quiz,
      lastCompletedAt: row.completedAt,
    });
  }

  return Array.from(byQuizId.values()).sort(
    (a, b) => b.lastCompletedAt.getTime() - a.lastCompletedAt.getTime()
  );
}

// `userIds` : limite aux étudiants donnés (ceux d'une classe).
function tentativesOf(quizId: string, userIds?: string[]) {
  return userIds
    ? and(
        eq(quizTentatives.quizId, quizId),
        inArray(quizTentatives.userId, userIds)
      )
    : eq(quizTentatives.quizId, quizId);
}

export async function getQuizSubmissionStats(
  quizId: string,
  userIds?: string[]
) {
  const tentatives =
    userIds?.length === 0
      ? []
      : await db.query.quizTentatives.findMany({
          where: tentativesOf(quizId, userIds),
          orderBy: [desc(quizTentatives.completedAt)],
          with: {
            user: { columns: { id: true, fullName: true, email: true } },
          },
        });

  const uniqueUsersCount = new Set(tentatives.map((t) => t.userId)).size;
  // Les copies en attente n'ont pas encore de note.
  const corrected = tentatives.filter((t) => t.status === "corrigee");
  const averagePercent =
    corrected.length === 0
      ? null
      : corrected.reduce((sum, t) => sum + scorePercent(t.score, t.totalPoints), 0) /
        corrected.length;

  // `tentatives` is already sorted most-recent-first, so the first attempt
  // seen per student is also their last one.
  const byStudent = new Map<
    string,
    QuizScore & {
      user: (typeof tentatives)[number]["user"];
      attempts: typeof tentatives;
      lastCompletedAt: Date;
    }
  >();
  for (const t of tentatives) {
    const existing = byStudent.get(t.userId);
    if (existing) {
      existing.attempts.push(t);
      continue;
    }
    byStudent.set(t.userId, {
      // Le quiz est fixé : on résume les tentatives de cet étudiant.
      ...summarizeAttempts(tentatives.filter((x) => x.userId === t.userId)),
      user: t.user,
      attempts: [t],
      lastCompletedAt: t.completedAt,
    });
  }

  return {
    tentatives,
    attemptsCount: tentatives.length,
    uniqueUsersCount,
    averagePercent,
    students: Array.from(byStudent.values()).sort(
      (a, b) => b.lastCompletedAt.getTime() - a.lastCompletedAt.getTime()
    ),
  };
}

// Tentatives accordées en plus de la limite à un étudiant, par quiz.
export async function getExtraAttemptsForUser(userId: string, quizIds: string[]) {
  if (quizIds.length === 0) return new Map<string, number>();
  const rows = await db.query.quizExtraAttempts.findMany({
    where: and(
      eq(quizExtraAttempts.userId, userId),
      inArray(quizExtraAttempts.quizId, quizIds)
    ),
  });
  return new Map(rows.map((r) => [r.quizId, r.extra]));
}

// Tentatives accordées en plus de la limite, par étudiant.
export async function getExtraAttempts(quizId: string) {
  const rows = await db.query.quizExtraAttempts.findMany({
    where: eq(quizExtraAttempts.quizId, quizId),
  });
  return Object.fromEntries(rows.map((r) => [r.userId, r.extra]));
}

export async function getQuizQuestionStats(
  quizId: string,
  userIds?: string[]
) {
  // Seules les questions corrigées automatiquement ont un « juste ou faux » :
  // réponses libres et oraux ont une note, lue dans chaque copie.
  const questions = (
    await db.query.quizQuestions.findMany({
      where: eq(quizQuestions.quizId, quizId),
      orderBy: [asc(quizQuestions.orderIndex)],
      with: { choix: true },
    })
  ).filter((q) => isAutoGraded(q.type));
  if (questions.length === 0) return [];

  const tentativeIds =
    userIds?.length === 0
      ? []
      : (
          await db.query.quizTentatives.findMany({
            where: tentativesOf(quizId, userIds),
            columns: { id: true },
          })
        ).map((t) => t.id);

  if (tentativeIds.length === 0) {
    return questions.map((q) => ({
      questionId: q.id,
      prompt: q.prompt,
      correctCount: 0,
      totalCount: 0,
    }));
  }

  const reponses = await db.query.quizReponses.findMany({
    where: inArray(quizReponses.tentativeId, tentativeIds),
  });

  const selectedByKey = new Map<string, Set<string>>();
  for (const r of reponses) {
    const key = `${r.tentativeId}:${r.questionId}`;
    const set = selectedByKey.get(key) ?? new Set<string>();
    set.add(r.choixId);
    selectedByKey.set(key, set);
  }

  return questions.map((q) => {
    const correctIds = new Set(
      q.choix.filter((c) => c.isCorrect).map((c) => c.id)
    );
    let correctCount = 0;
    for (const tentativeId of tentativeIds) {
      const selected =
        selectedByKey.get(`${tentativeId}:${q.id}`) ?? new Set<string>();
      const isCorrect =
        selected.size === correctIds.size &&
        [...selected].every((id) => correctIds.has(id));
      if (isCorrect) correctCount += 1;
    }
    return {
      questionId: q.id,
      prompt: q.prompt,
      correctCount,
      totalCount: tentativeIds.length,
    };
  });
}

// Corrections d'une tentative, telles que l'élève peut les voir.
export function buildCorrections(
  questions: {
    id: string;
    prompt: string;
    explanation: string | null;
    type: QuestionType;
    points: number;
    choix: { id: string; label: string; isCorrect: boolean }[];
  }[],
  reponses: { questionId: string; choixId: string }[],
  notees: {
    questionId: string;
    answer: string | null;
    points: number | null;
    comment: string | null;
  }[]
): QuizCorrection[] {
  const selectedByQuestion = new Map<string, string[]>();
  for (const reponse of reponses) {
    const list = selectedByQuestion.get(reponse.questionId) ?? [];
    list.push(reponse.choixId);
    selectedByQuestion.set(reponse.questionId, list);
  }
  const noteeByQuestion = new Map(notees.map((n) => [n.questionId, n]));

  return questions.map((q) => {
      const selected = selectedByQuestion.get(q.id) ?? [];
      const notee = noteeByQuestion.get(q.id);
      let awardedPoints: number | null = notee?.points ?? null;
      if (isAutoGraded(q.type)) {
        const correctIds = new Set(
          q.choix.filter((c) => c.isCorrect).map((c) => c.id)
        );
        const isCorrect =
          selected.length === correctIds.size &&
          selected.every((id) => correctIds.has(id));
        awardedPoints = isCorrect ? q.points : 0;
      }
      return {
        questionId: q.id,
        prompt: q.prompt,
        explanation: q.explanation,
        type: q.type,
        points: q.points,
        selectedChoixIds: selected,
        choix: q.choix.map((c) => ({
          id: c.id,
          label: c.label,
          isCorrect: c.isCorrect,
        })),
        answer: notee?.answer ?? null,
        awardedPoints,
        comment: notee?.comment ?? null,
      };
    });
}

export async function getTentativeDetail(tentativeId: string, userId: string) {
  const tentative = await db.query.quizTentatives.findFirst({
    where: and(
      eq(quizTentatives.id, tentativeId),
      eq(quizTentatives.userId, userId)
    ),
    with: {
      quiz: true,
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

  const corrections = buildCorrections(
    questions,
    tentative.reponses,
    tentative.reponsesNotees
  );

  return { tentative, corrections };
}

// Nombre de tentatives qui ont répondu à chaque question du quiz (choix
// cochés, réponse libre ou note d'oral) : retirer une question efface ces
// réponses, l'éditeur prévient avant.
export async function getAnsweredQuestionCounts(quizId: string) {
  const [choixRows, noteeRows] = await Promise.all([
    db
      .select({
        questionId: quizReponses.questionId,
        tentativeId: quizReponses.tentativeId,
      })
      .from(quizReponses)
      .innerJoin(quizQuestions, eq(quizQuestions.id, quizReponses.questionId))
      .where(eq(quizQuestions.quizId, quizId)),
    db
      .select({
        questionId: quizReponsesNotees.questionId,
        tentativeId: quizReponsesNotees.tentativeId,
      })
      .from(quizReponsesNotees)
      .innerJoin(
        quizQuestions,
        eq(quizQuestions.id, quizReponsesNotees.questionId)
      )
      .where(eq(quizQuestions.quizId, quizId)),
  ]);
  const byQuestion = new Map<string, Set<string>>();
  for (const r of [...choixRows, ...noteeRows]) {
    const set = byQuestion.get(r.questionId) ?? new Set<string>();
    set.add(r.tentativeId);
    byQuestion.set(r.questionId, set);
  }
  return Object.fromEntries(
    [...byQuestion].map(([questionId, set]) => [questionId, set.size])
  );
}
