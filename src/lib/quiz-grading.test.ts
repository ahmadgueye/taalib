import { describe, expect, it } from "vitest";

import {
  gradeQuestions,
  isHalfPoint,
  totalPoints,
} from "@/lib/quiz-grading";

const questions = [
  {
    id: "q1",
    prompt: "Un seul bon choix",
    explanation: null,
    type: "qcm" as const,
    points: 1,
    choix: [
      { id: "a", label: "A", isCorrect: true },
      { id: "b", label: "B", isCorrect: false },
    ],
  },
  {
    id: "q2",
    prompt: "Deux bons choix",
    explanation: "Les deux.",
    type: "qcm" as const,
    points: 1,
    choix: [
      { id: "c", label: "C", isCorrect: true },
      { id: "d", label: "D", isCorrect: true },
      { id: "e", label: "E", isCorrect: false },
    ],
  },
];

describe("gradeQuestions", () => {
  it("counts a question right only with exactly the correct choices", () => {
    const { score } = gradeQuestions(
      questions,
      new Map([
        ["q1", new Set(["a"])],
        ["q2", new Set(["c"])],
      ])
    );
    expect(score).toBe(1);
  });

  it("rejects an extra wrong choice", () => {
    const { score } = gradeQuestions(
      questions,
      new Map([
        ["q1", new Set(["a", "b"])],
        ["q2", new Set(["c", "d"])],
      ])
    );
    expect(score).toBe(1);
  });

  it("returns a correction per question, unanswered ones included", () => {
    const { score, corrections } = gradeQuestions(questions, new Map());
    expect(score).toBe(0);
    expect(corrections.map((c) => c.selectedChoixIds)).toEqual([[], []]);
    expect(corrections[1].explanation).toBe("Les deux.");
  });
});

describe("gradeQuestions with points and free answers", () => {
  const mixed = [
    { ...questions[0], points: 2 },
    {
      id: "q3",
      prompt: "Explique",
      explanation: "Corrigé",
      type: "reponse_libre" as const,
      points: 4,
      choix: [],
    },
  ];

  it("scores the automatic part and leaves free answers pending", () => {
    const result = gradeQuestions(
      mixed,
      new Map([["q1", new Set(["a"])]]),
      new Map([["q3", "  Ma réponse  "]])
    );
    expect(result.score).toBe(2);
    expect(result.total).toBe(6);
    expect(result.pending).toBe(true);
    const free = result.corrections.find((c) => c.questionId === "q3");
    expect(free?.answer).toBe("Ma réponse");
    expect(free?.awardedPoints).toBeNull();
  });

  it("is not pending without free answer", () => {
    expect(gradeQuestions(questions, new Map()).pending).toBe(false);
  });
});

describe("totalPoints", () => {
  it("sums every graded question", () => {
    expect(
      totalPoints([
        { type: "qcm", points: 1 },
        { type: "critere_oral", points: 4.5 },
      ])
    ).toBe(5.5);
  });
});

describe("isHalfPoint", () => {
  it("accepts half points only", () => {
    expect(isHalfPoint(2.5)).toBe(true);
    expect(isHalfPoint(3)).toBe(true);
    expect(isHalfPoint(2.25)).toBe(false);
    expect(isHalfPoint(Number.NaN)).toBe(false);
  });
});
