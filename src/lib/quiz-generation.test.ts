import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ parse: vi.fn() }));

vi.mock("@anthropic-ai/sdk", () => {
  class APIError extends Error {
    status = 500;
  }
  class AuthenticationError extends APIError {}
  class RateLimitError extends APIError {}
  class Anthropic {
    static APIError = APIError;
    static AuthenticationError = AuthenticationError;
    static RateLimitError = RateLimitError;
    beta = { messages: { parse: mocks.parse } };
  }
  return { default: Anthropic };
});
vi.mock("@anthropic-ai/sdk/helpers/beta/zod", () => ({
  betaZodOutputFormat: () => ({}),
}));

import Anthropic from "@anthropic-ai/sdk";

import { formatOralQuestions } from "@/lib/oral-preparation";
import {
  generateOral,
  generateQuestions,
  keepValidOral,
  keepValidQuestions,
} from "@/lib/quiz-generation";

const lessons = [{ title: "Les piliers", content: "L'islam a cinq piliers." }];

const good = {
  prompt: "Combien y a-t-il de piliers ?",
  type: "qcm" as const,
  explanation: "La leçon en cite cinq.",
  choix: [
    { label: "Cinq", isCorrect: true },
    { label: "Trois", isCorrect: false },
  ],
};

beforeEach(() => {
  mocks.parse.mockReset();
});

describe("keepValidQuestions", () => {
  it("drops questions the editor would reject", () => {
    const { questions, dropped } = keepValidQuestions([
      good,
      { ...good, choix: [{ label: "Cinq", isCorrect: false }] },
      { ...good, prompt: " " },
      {
        ...good,
        type: "vrai_faux",
        choix: [
          { label: "Oui", isCorrect: true },
          { label: "Non", isCorrect: false },
        ],
      },
    ]);
    expect(questions).toEqual([good]);
    expect(dropped).toBe(3);
  });

  it("puts Vrai before Faux", () => {
    const { questions } = keepValidQuestions([
      {
        ...good,
        type: "vrai_faux",
        choix: [
          { label: "Faux", isCorrect: true },
          { label: "Vrai", isCorrect: false },
        ],
      },
    ]);
    expect(questions[0].choix).toEqual([
      { label: "Vrai", isCorrect: false },
      { label: "Faux", isCorrect: true },
    ]);
  });
});

describe("generateQuestions", () => {
  it("returns the valid generated questions", async () => {
    mocks.parse.mockResolvedValue({
      stop_reason: "end_turn",
      parsed_output: { questions: [good] },
      usage: { input_tokens: 10_000, output_tokens: 5_000 },
    });
    const result = await generateQuestions({
      lessons,
      count: 5,
      instructions: "Insiste sur la prière.",
    });
    // 10 000 × 4 $ + 5 000 × 20 $ par million de tokens.
    expect(result).toEqual({ questions: [good], dropped: 0, cost: 0.14 });
    const request = mocks.parse.mock.calls[0][0];
    expect(request.fallbacks).toBe("default");
    expect(request.messages[0].content).toContain(
      '<lecon titre="Les piliers">'
    );
    expect(request.messages[0].content).toContain(
      "Écris 5 questions de quiz sur cette leçon."
    );
    expect(request.messages[0].content).toContain("Insiste sur la prière.");
  });

  it("tells the model how many lessons to spread the questions over", async () => {
    mocks.parse.mockResolvedValue({
      stop_reason: "end_turn",
      parsed_output: { questions: [good] },
      usage: { input_tokens: 0, output_tokens: 0 },
    });
    await generateQuestions({
      lessons: [...lessons, { title: "La prière", content: "Cinq prières." }],
      count: 10,
      instructions: "",
    });
    const request = mocks.parse.mock.calls[0][0];
    expect(request.messages[0].content).toContain(
      "Écris 10 questions de quiz sur ces 2 leçons."
    );
    expect(request.system).toContain("au moins une question par leçon");
  });

  it("reports a refusal", async () => {
    mocks.parse.mockResolvedValue({
      stop_reason: "refusal",
      parsed_output: null,
    });
    expect(
      await generateQuestions({ lessons, count: 5, instructions: "" })
    ).toEqual({ error: "Le modèle a refusé de générer ce contenu." });
  });

  it("turns API errors into a message", async () => {
    mocks.parse.mockRejectedValue(
      new Anthropic.AuthenticationError(401, undefined, "bad", new Headers())
    );
    expect(
      await generateQuestions({ lessons, count: 5, instructions: "" })
    ).toEqual({ error: "Clé API Anthropic invalide." });
  });

  it("does not call the API for empty lessons", async () => {
    expect(
      await generateQuestions({
        lessons: [{ title: "Vide", content: "" }],
        count: 5,
        instructions: "",
      })
    ).toEqual({ error: "Les leçons choisies sont vides." });
    expect(mocks.parse).not.toHaveBeenCalled();
  });
});

const oralOutput = {
  consignes: " Révise la sourate. ",
  criteres: [
    {
      libelle: "Compréhension",
      descriptif: "Explique le sens.",
      points: 10,
      questions: [
        { question: " Que demande Al-Falaq ? ", reponse: "La protection." },
        { question: " ", reponse: "Vide" },
      ],
    },
    { libelle: "Récitation", descriptif: "Sans erreur.", points: 10, questions: [] },
    { libelle: "Barème faux", descriptif: "", points: 2.25, questions: [] },
  ],
};

const myGrid = [
  { prompt: "Sens", explanation: "" },
  { prompt: "Tajwid", explanation: "Sans faute." },
];

describe("keepValidOral", () => {
  it("keeps a new grid with half points and clean questions", () => {
    const result = keepValidOral(
      oralOutput,
      { consignes: true, grille: true },
      []
    );
    expect(result.consignes).toBe("Révise la sourate.");
    expect(result.criteria.map((c) => c.prompt)).toEqual([
      "Compréhension",
      "Récitation",
    ]);
    expect(result.criteria[0].questions).toEqual([
      { question: "Que demande Al-Falaq ?", answer: "La protection." },
    ]);
  });

  it("puts the questions in the teacher's own criteria, in order", () => {
    const result = keepValidOral(
      oralOutput,
      { consignes: false, grille: false },
      myGrid
    );
    expect(result.consignes).toBeNull();
    expect(result.criteria.map((c) => c.prompt)).toEqual(["Sens", "Tajwid"]);
    expect(result.criteria[0].questions).toHaveLength(1);
    expect(result.criteria[1].questions).toEqual([]);
  });
});

describe("formatOralQuestions", () => {
  it("numbers the questions with their expected answer", () => {
    expect(
      formatOralQuestions([
        { question: "Q1 ?", answer: "R1" },
        { question: "Q2 ?", answer: "" },
      ])
    ).toBe("1. Q1 ?\n→ R1\n\n2. Q2 ?");
  });
});

describe("generateOral", () => {
  const ok = {
    stop_reason: "end_turn",
    parsed_output: oralOutput,
    usage: { input_tokens: 0, output_tokens: 0 },
  };

  it("asks for a new grid and no instructions", async () => {
    mocks.parse.mockResolvedValue(ok);
    const result = await generateOral({
      lessons,
      count: 6,
      parts: { consignes: false, grille: true },
      existing: [],
      instructions: "",
    });
    expect("error" in result).toBe(false);
    const content = mocks.parse.mock.calls[0][0].messages[0].content;
    expect(content).toContain("Prépare une évaluation orale sur cette leçon");
    expect(content).toContain("avec 6 questions en tout");
    expect(content).toContain("Propose la grille de critères.");
    expect(content).toContain("Laisse les consignes vides.");
  });

  it("gives the model the teacher's grid to keep", async () => {
    mocks.parse.mockResolvedValue(ok);
    await generateOral({
      lessons,
      count: 4,
      parts: { consignes: true, grille: false },
      existing: myGrid,
      instructions: "",
    });
    const content = mocks.parse.mock.calls[0][0].messages[0].content;
    expect(content).toContain("Prépare une évaluation orale");
    expect(content).toContain("1. Sens\n2. Tajwid — Sans faute.");
    expect(content).toContain("Écris aussi les consignes");
  });

  it("needs a criterion when the grid is kept", async () => {
    expect(
      await generateOral({
        lessons,
        count: 3,
        parts: { consignes: false, grille: false },
        existing: [],
        instructions: "",
      })
    ).toEqual({ error: "Ajoute d'abord un critère, ou coche « La grille »." });
    expect(mocks.parse).not.toHaveBeenCalled();
  });

  it("fails when the new grid is unusable", async () => {
    mocks.parse.mockResolvedValue({
      ...ok,
      parsed_output: { ...oralOutput, criteres: [] },
    });
    expect(
      await generateOral({
        lessons,
        count: 3,
        parts: { consignes: true, grille: true },
        existing: [],
        instructions: "",
      })
    ).toEqual({ error: "La grille générée est inexploitable. Réessaie." });
  });
});
