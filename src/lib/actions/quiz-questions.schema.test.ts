import { describe, expect, it } from "vitest";

import {
  checkQuestionsForFormat,
  questionsSchema,
} from "@/lib/actions/quiz-questions.schema";

function makeQuestion(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    prompt: "Quel est le premier pilier de l'islam ?",
    type: "qcm",
    choix: [
      { label: "La Shahada", isCorrect: true },
      { label: "Le jeûne", isCorrect: false },
    ],
    ...overrides,
  };
}

describe("questionsSchema", () => {
  it("accepts a well-formed QCM question", () => {
    const result = questionsSchema.safeParse([makeQuestion()]);
    expect(result.success).toBe(true);
  });

  it("rejects an empty question list", () => {
    const result = questionsSchema.safeParse([]);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].message).toBe(
        "Ajoutez au moins une question."
      );
    }
  });

  it("rejects a question with a blank prompt", () => {
    const result = questionsSchema.safeParse([makeQuestion({ prompt: "  " })]);
    expect(result.success).toBe(false);
  });

  it("rejects a question with fewer than 2 choices", () => {
    const result = questionsSchema.safeParse([
      makeQuestion({ choix: [{ label: "Seul choix", isCorrect: true }] }),
    ]);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].message).toBe(
        "Chaque question doit avoir au moins 2 choix."
      );
    }
  });

  it("rejects a question with no correct choice", () => {
    const result = questionsSchema.safeParse([
      makeQuestion({
        choix: [
          { label: "A", isCorrect: false },
          { label: "B", isCorrect: false },
        ],
      }),
    ]);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].message).toBe(
        "Chaque question doit avoir au moins une bonne réponse."
      );
    }
  });

  it("accepts a vrai_faux question with exactly one correct choice", () => {
    const result = questionsSchema.safeParse([
      makeQuestion({
        type: "vrai_faux",
        choix: [
          { label: "Vrai", isCorrect: true },
          { label: "Faux", isCorrect: false },
        ],
      }),
    ]);
    expect(result.success).toBe(true);
  });

  it("rejects a vrai_faux question with two correct choices", () => {
    const result = questionsSchema.safeParse([
      makeQuestion({
        type: "vrai_faux",
        choix: [
          { label: "Vrai", isCorrect: true },
          { label: "Faux", isCorrect: true },
        ],
      }),
    ]);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].message).toBe(
        "Une question Vrai/Faux doit avoir exactement une bonne réponse."
      );
    }
  });
});

describe("questionsSchema with points and teacher-graded types", () => {
  it("accepts a free answer without choices and keeps its points", () => {
    const result = questionsSchema.safeParse([
      makeQuestion({ type: "reponse_libre", choix: [], points: 2.5 }),
    ]);
    expect(result.success).toBe(true);
    if (result.success) expect(result.data[0].points).toBe(2.5);
  });

  it("rejects quarter points", () => {
    const result = questionsSchema.safeParse([
      makeQuestion({ type: "critere_oral", choix: [], points: 1.25 }),
    ]);
    expect(result.success).toBe(false);
  });

  it("drops stray choices from a criterion", () => {
    const result = questionsSchema.safeParse([
      makeQuestion({ type: "critere_oral", points: 4 }),
    ]);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data[0].points).toBe(4);
      expect(result.data[0].choix).toEqual([]);
    }
  });

  it("keeps private questions on a criterion only", () => {
    const result = questionsSchema.safeParse([
      makeQuestion({ type: "critere_oral", choix: [], preparation: "Q ?" }),
      makeQuestion({ preparation: "Q ?" }),
    ]);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data[0].preparation).toBe("Q ?");
      expect(result.data[1].preparation).toBeUndefined();
    }
  });

  it("keeps a QCM at 1 point", () => {
    const result = questionsSchema.safeParse([makeQuestion({ points: 3 })]);
    expect(result.success).toBe(true);
    if (result.success) expect(result.data[0].points).toBe(1);
  });

  it("defaults old drafts to 1 point", () => {
    const result = questionsSchema.safeParse([makeQuestion()]);
    if (result.success) expect(result.data[0].points).toBe(1);
  });
});

describe("checkQuestionsForFormat", () => {
  it("keeps grids out of a written quiz", () => {
    expect(checkQuestionsForFormat("ecrit", [{ type: "qcm" }, { type: "reponse_libre" }])).toBeNull();
    expect(checkQuestionsForFormat("ecrit", [{ type: "critere_oral" }])).toMatch(/Question 1/);
  });

  it("requires a criterion for an oral or a homework", () => {
    expect(checkQuestionsForFormat("oral", [])).toMatch(/critère/);
    expect(
      checkQuestionsForFormat("oral", [{ type: "critere_oral" }])
    ).toBeNull();
    expect(checkQuestionsForFormat("oral", [{ type: "qcm" }])).toMatch(/Question 1/);
  });
});
