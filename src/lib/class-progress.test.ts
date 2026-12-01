import { describe, expect, it } from "vitest";

import {
  buildClassProgress,
  buildClassQuizProgress,
  buildClassWatchlist,
  isInactive,
  type ClassProgressInput,
} from "@/lib/class-progress";
const day = (n: number) => new Date(Date.UTC(2026, 0, n));

function input(overrides: Partial<ClassProgressInput> = {}): ClassProgressInput {
  return {
    members: [{ userId: "u1", email: "a@x.test", fullName: "Aïcha", leftAt: null }],
    ressources: [],
    quiz: [],
    completions: [],
    attempts: [],
    memorization: [],
    ...overrides,
  };
}

describe("buildClassProgress", () => {
  it("counts lessons read among those unlocked for the class only", () => {
    const [row] = buildClassProgress(
      input({
        ressources: [
          { id: "r1", unlockedAt: day(1) },
          { id: "r2", unlockedAt: day(2) },
        ],
        completions: [
          { userId: "u1", ressourceId: "r1", completedAt: day(3) },
          // Lue ailleurs (autre classe, contenu public) : hors périmètre.
          { userId: "u1", ressourceId: "autre", completedAt: day(4) },
          { userId: "u2", ressourceId: "r2", completedAt: day(4) },
        ],
      })
    );
    expect(row.lessons).toEqual({ read: 1, total: 2 });
  });

  it("counts a quiz as passed on the best attempt, and averages best scores of attempted quizzes", () => {
    const [row] = buildClassProgress(
      input({
        quiz: [
          { id: "q1", unlockedAt: day(1), passingScore: 80 },
          { id: "q2", unlockedAt: day(1), passingScore: 80 },
          { id: "q3", unlockedAt: day(1), passingScore: 80 },
        ],
        attempts: [
          { userId: "u1", quizId: "q1", score: 5, totalPoints: 10, status: "corrigee", byStudent: true, completedAt: day(2) },
          { userId: "u1", quizId: "q1", score: 9, totalPoints: 10, status: "corrigee", byStudent: true, completedAt: day(3) },
          { userId: "u1", quizId: "q2", score: 3, totalPoints: 5, status: "corrigee", byStudent: true, completedAt: day(3) },
        ],
      })
    );
    // q1 : meilleur 90 % (réussi) ; q2 : 60 % ; q3 : pas tenté.
    expect(row.quiz).toEqual({ passed: 1, total: 3, averageScore: 75, blocked: 0, pending: 0 });
  });

  it("has no average when no quiz was attempted", () => {
    const [row] = buildClassProgress(
      input({ quiz: [{ id: "q1", unlockedAt: day(1), passingScore: 80 }] })
    );
    expect(row.quiz).toEqual({ passed: 0, total: 1, averageScore: null, blocked: 0, pending: 0 });
  });

  it("flags failed quizzes with no attempt left, minus granted attempts", () => {
    const [row] = buildClassProgress(
      input({
        quiz: [
          { id: "q1", unlockedAt: day(1), passingScore: 80, maxAttempts: 2 },
          { id: "q2", unlockedAt: day(1), passingScore: 80, maxAttempts: 2 },
          { id: "q3", unlockedAt: day(1), passingScore: 80, maxAttempts: 1 },
          { id: "q4", unlockedAt: day(1), passingScore: 80, maxAttempts: null },
        ],
        attempts: [
          // q1 : 2 échecs, plus de tentative → bloqué.
          { userId: "u1", quizId: "q1", score: 1, totalPoints: 10, status: "corrigee", byStudent: true, completedAt: day(2) },
          { userId: "u1", quizId: "q1", score: 2, totalPoints: 10, status: "corrigee", byStudent: true, completedAt: day(2) },
          // q2 : 2 échecs mais une tentative accordée.
          { userId: "u1", quizId: "q2", score: 1, totalPoints: 10, status: "corrigee", byStudent: true, completedAt: day(2) },
          { userId: "u1", quizId: "q2", score: 1, totalPoints: 10, status: "corrigee", byStudent: true, completedAt: day(2) },
          // q3 : réussi à la seule tentative.
          { userId: "u1", quizId: "q3", score: 9, totalPoints: 10, status: "corrigee", byStudent: true, completedAt: day(2) },
          // q4 : illimité.
          { userId: "u1", quizId: "q4", score: 0, totalPoints: 10, status: "corrigee", byStudent: true, completedAt: day(2) },
        ],
        extraAttempts: [{ userId: "u1", quizId: "q2", extra: 1 }],
      })
    );
    expect(row.quiz.blocked).toBe(1);
  });

  it("waits for the correction of a copy and ignores teacher-entered sessions for activity", () => {
    const [row] = buildClassProgress(
      input({
        quiz: [
          { id: "q1", unlockedAt: day(1), passingScore: 80, maxAttempts: 1 },
          { id: "oral", unlockedAt: day(1), passingScore: 80, maxAttempts: null },
        ],
        attempts: [
          // Copie en attente : ni réussie, ni bloquante malgré la limite.
          { userId: "u1", quizId: "q1", score: 10, totalPoints: 10, status: "a_corriger", byStudent: true, completedAt: day(2) },
          // Oral noté par l'admin plus tard : pas une activité de l'étudiant.
          { userId: "u1", quizId: "oral", score: 18, totalPoints: 20, status: "corrigee", byStudent: false, completedAt: day(6) },
        ],
      })
    );
    expect(row.quiz).toEqual({ passed: 1, total: 2, averageScore: 90, blocked: 0, pending: 1 });
    expect(row.lastActivityAt).toEqual(day(2));
  });

  it("judges a former student only on what was unlocked before they left", () => {
    const [row] = buildClassProgress(
      input({
        members: [{ userId: "u1", email: "a@x.test", fullName: null, leftAt: day(5) }],
        ressources: [
          { id: "r1", unlockedAt: day(1) },
          { id: "r2", unlockedAt: day(10) },
        ],
        quiz: [{ id: "q1", unlockedAt: day(10), passingScore: 80 }],
      })
    );
    expect(row.lessons.total).toBe(1);
    expect(row.quiz.total).toBe(0);
    expect(row.name).toBe("a@x.test");
  });

  it("weighs memorization by words, like /memorisation, and counts verses to reinforce", () => {
    const [full, none] = buildClassProgress(
      input({
        members: [
          { userId: "u1", email: "a@x.test", fullName: "A", leftAt: null },
          { userId: "u2", email: "b@x.test", fullName: "B", leftAt: null },
        ],
        memorization: [
          // Al-Fatiha : 29 mots, dont 4 + 4 pour les versets 1 et 2.
          { userId: "u1", verseKey: "1:1", status: "maitrise", updatedAt: day(2) },
          { userId: "u1", verseKey: "1:2", status: "maitrise", updatedAt: day(2) },
          { userId: "u1", verseKey: "1:7", status: "a_renforcer", updatedAt: day(3) },
        ],
      })
    );
    expect(full.quran.percent).toBeCloseTo((8 / 77429) * 100);
    expect(full.quran.aRenforcer).toBe(1);
    expect(none.quran).toEqual({ percent: 0, aRenforcer: 0 });
  });

  it("takes the latest of lessons and quizzes as last activity", () => {
    const [row] = buildClassProgress(
      input({
        completions: [{ userId: "u1", ressourceId: "autre", completedAt: day(3) }],
        attempts: [
          { userId: "u1", quizId: "q", score: 1, totalPoints: 1, status: "corrigee", byStudent: true, completedAt: day(8) },
        ],
        memorization: [
          { userId: "u1", verseKey: "1:1", status: "en_cours", updatedAt: day(5) },
        ],
      })
    );
    expect(row.lastActivityAt).toEqual(day(8));
    expect(buildClassProgress(input())[0].lastActivityAt).toBeNull();
  });

  it("ignores memorization marked by the admin for last activity", () => {
    const [row] = buildClassProgress(
      input({
        completions: [{ userId: "u1", ressourceId: "autre", completedAt: day(3) }],
        memorization: [
          { userId: "u1", verseKey: "1:1", status: "maitrise", updatedAt: day(9) },
        ],
      })
    );
    expect(row.lastActivityAt).toEqual(day(3));
    const [onlyMarked] = buildClassProgress(
      input({
        memorization: [
          { userId: "u1", verseKey: "1:1", status: "maitrise", updatedAt: day(9) },
        ],
      })
    );
    expect(onlyMarked.lastActivityAt).toBeNull();
  });
});

describe("isInactive", () => {
  it("flags students without activity for more than 7 days, or with none", () => {
    expect(isInactive(day(1), day(8))).toBe(false);
    expect(isInactive(day(1), day(9))).toBe(true);
    expect(isInactive(null, day(1))).toBe(true);
  });
});

describe("buildClassQuizProgress", () => {
  it("sums up each quiz over the students who can see it", () => {
    const progress = buildClassQuizProgress(
      input({
        members: [
          { userId: "u1", email: "a@x.test", fullName: null, leftAt: null },
          { userId: "u2", email: "b@x.test", fullName: null, leftAt: null },
          { userId: "u3", email: "c@x.test", fullName: null, leftAt: null },
          // Parti avant le déblocage : ne compte pas.
          { userId: "u4", email: "d@x.test", fullName: null, leftAt: day(2) },
        ],
        quiz: [{ id: "q1", unlockedAt: day(5), passingScore: 80, maxAttempts: 1 }],
        attempts: [
          { userId: "u1", quizId: "q1", score: 9, totalPoints: 10, status: "corrigee", byStudent: true, completedAt: day(6) },
          { userId: "u2", quizId: "q1", score: 5, totalPoints: 10, status: "corrigee", byStudent: true, completedAt: day(6) },
        ],
      })
    );
    expect(progress.q1).toEqual({
      students: 3,
      passed: 1,
      attempted: 2,
      blocked: 1,
      averageScore: 70,
    });
  });
});

describe("buildClassWatchlist", () => {
  const members = [
    { userId: "u1", email: "a@x.test", fullName: "Aïcha", leftAt: null, joinedAt: day(1) },
    { userId: "u2", email: "b@x.test", fullName: "Bilal", leftAt: null, joinedAt: day(1) },
    // Ancien élève : jamais signalé.
    { userId: "u3", email: "c@x.test", fullName: "Cheikh", leftAt: day(20), joinedAt: day(1) },
  ];
  const quiz = [
    { id: "q1", title: "Quiz 1", unlockedAt: day(1), passingScore: 80, maxAttempts: 1 },
  ];
  const fail = (userId: string, n: number) => ({
    userId,
    quizId: "q1",
    score: 2,
    totalPoints: 10,
    status: "corrigee" as const,
    byStudent: true,
    completedAt: day(n),
  });

  it("lists active students blocked on a quiz, with its title", () => {
    const watch = buildClassWatchlist(
      input({ members, quiz, attempts: [fail("u1", 25), fail("u3", 10)] }),
      day(26)
    );
    expect(watch.blocked).toEqual([
      { userId: "u1", name: "Aïcha", quizId: "q1", quizTitle: "Quiz 1" },
    ]);
  });

  it("flags inactive active students, oldest first, but not someone who just joined", () => {
    const watch = buildClassWatchlist(
      input({
        members: [
          ...members,
          { userId: "u4", email: "d@x.test", fullName: "Diallo", leftAt: null, joinedAt: day(28) },
        ],
        quiz,
        attempts: [fail("u1", 15)],
      }),
      day(30)
    );
    expect(watch.inactive.map((s) => s.name)).toEqual(["Bilal", "Aïcha"]);
    expect(watch.inactive[0].lastActivityAt).toBeNull();
  });

  it("flags a quiz that fewer than half of the students who tried passed", () => {
    const pass = { ...fail("u2", 3), score: 9 };
    const failing = buildClassWatchlist(
      input({ members, quiz, attempts: [fail("u1", 2), fail("u3", 2)] }),
      day(3)
    );
    expect(failing.strugglingQuiz).toEqual([
      { quizId: "q1", quizTitle: "Quiz 1", passed: 0, attempted: 2 },
    ]);
    // Un seul essai ne suffit pas, et la moitié de réussite non plus.
    expect(
      buildClassWatchlist(input({ members, quiz, attempts: [fail("u1", 2)] }), day(3))
        .strugglingQuiz
    ).toEqual([]);
    expect(
      buildClassWatchlist(input({ members, quiz, attempts: [fail("u1", 2), pass] }), day(3))
        .strugglingQuiz
    ).toEqual([]);
  });

  it("lists the orals and homework active students have not passed yet", () => {
    const oral = {
      id: "oral",
      title: "Oral final",
      unlockedAt: day(1),
      passingScore: 80,
      maxAttempts: null,
      format: "oral" as const,
    };
    const watch = buildClassWatchlist(
      input({
        members,
        quiz: [oral],
        attempts: [
          // u2 a réussi, u1 a échoué : il reste à repasser.
          { userId: "u2", quizId: "oral", score: 18, totalPoints: 20, status: "corrigee", byStudent: false, completedAt: day(2) },
          { userId: "u1", quizId: "oral", score: 8, totalPoints: 20, status: "corrigee", byStudent: false, completedAt: day(2) },
        ],
      }),
      day(3)
    );
    expect(watch.oralsToGrade).toEqual([
      { userId: "u1", name: "Aïcha", quizId: "oral", quizTitle: "Oral final" },
    ]);
    // Ni « bloqué » ni « peu réussi » : c'est l'admin qui note.
    expect(watch.blocked).toEqual([]);
    expect(watch.strugglingQuiz).toEqual([]);
  });
});
