import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";

import { questionSchema } from "@/lib/actions/quiz-questions.schema";
import { isHalfPoint } from "@/lib/quiz-grading";
import { usageCost } from "@/lib/quiz-generation-cost";
import type { ImportedQuestion } from "@/lib/quiz-import";

// Server-only : génère des questions de quiz, ou la préparation d'un oral,
// à partir des leçons écrites d'une thématique, avec Claude. Lit ANTHROPIC_API_KEY, qui ne doit jamais
// arriver côté navigateur. Sans clé, la génération n'est pas proposée.

export const QUIZ_GENERATION_MODEL = "claude-opus-5-5";
export const MIN_QUESTIONS = 3;
export const MAX_QUESTIONS = 20;
// Environ 100 000 tokens : bien plus que les leçons d'une thématique.
const MAX_SOURCE_CHARS = 400_000;

export function isQuizGenerationEnabled() {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

const SYSTEM_PROMPT = `Tu es un enseignant qui prépare des quiz pour les étudiants d'une école d'enseignement islamique en ligne.

On te donne une ou plusieurs leçons. Tu écris des questions qui vérifient que l'étudiant a compris et retenu ces leçons.

Règles :
- Appuie-toi uniquement sur le contenu des leçons fournies. N'ajoute aucune information, aucun avis ni aucune référence qui n'y figure pas. Si une notion est ambiguë dans la leçon, ne pose pas de question dessus.
- Répartis les questions entre les leçons : au moins une question par leçon quand le nombre de questions le permet, puis davantage sur les leçons les plus riches. S'il y a plus de leçons que de questions, choisis les notions les plus importantes de l'ensemble.
- Privilégie les notions importantes aux détails anecdotiques.
- Mélange des questions à une seule bonne réponse, à plusieurs bonnes réponses, et des Vrai/Faux.
- QCM ("qcm") : 3 ou 4 choix, avec des mauvaises réponses plausibles. Indique toutes les bonnes réponses.
- Vrai/Faux ("vrai_faux") : exactement deux choix, « Vrai » puis « Faux », dont un seul correct.
- L'explication dit en une ou deux phrases pourquoi la réponse est correcte, d'après la leçon.
- Écris en français, en texte simple, sans Markdown. Conserve les termes arabes tels qu'ils sont écrits dans la leçon.`;

const outputSchema = z.object({
  questions: z.array(
    z.object({
      prompt: z.string(),
      type: z.enum(["qcm", "vrai_faux"]),
      explanation: z.string(),
      choix: z.array(z.object({ label: z.string(), isCorrect: z.boolean() })),
    })
  ),
});

export type GenerationLesson = { title: string; content: string };

// `cost` : coût réel en dollars, d'après les tokens consommés (approximatif
// si l'API a dû passer par le modèle de repli).
export type GenerationResult =
  | { questions: ImportedQuestion[]; dropped: number; cost: number }
  | { error: string };

function lessonSources(lessons: GenerationLesson[]) {
  return lessons
    .map(
      (l) =>
        `<lecon titre="${l.title.replace(/"/g, "'")}">\n${l.content.trim()}\n</lecon>`
    )
    .join("\n\n");
}

function teacherInstructions(instructions: string) {
  return instructions.trim()
    ? `\n\nConsigne de l'enseignant : ${instructions.trim()}`
    : "";
}

function aboutLessons(lessons: GenerationLesson[]) {
  return lessons.length > 1 ? `ces ${lessons.length} leçons` : "cette leçon";
}

function buildUserMessage(
  lessons: GenerationLesson[],
  count: number,
  instructions: string
) {
  return `${lessonSources(lessons)}\n\nÉcris ${count} questions de quiz sur ${aboutLessons(lessons)}.${teacherInstructions(instructions)}`;
}

// Garde les questions qui respectent les règles de l'éditeur (comme à
// l'import) et remet « Vrai » et « Faux » dans l'ordre habituel.
export function keepValidQuestions(
  raw: z.infer<typeof outputSchema>["questions"]
) {
  const questions: ImportedQuestion[] = [];
  for (const q of raw) {
    const choix =
      q.type === "vrai_faux"
        ? [...q.choix].sort((a, b) =>
            a.label.trim().toLowerCase() === "vrai"
              ? -1
              : b.label.trim().toLowerCase() === "vrai"
                ? 1
                : 0
          )
        : q.choix;
    const candidate = {
      prompt: q.prompt.trim(),
      type: q.type,
      explanation: q.explanation.trim(),
      choix: choix.map((c) => ({
        label: c.label.trim(),
        isCorrect: c.isCorrect,
      })),
    };
    const labels = candidate.choix.map((c) => c.label.toLowerCase()).sort();
    const trueFalseOk =
      q.type !== "vrai_faux" ||
      (labels.length === 2 && labels[0] === "faux" && labels[1] === "vrai");
    if (trueFalseOk && questionSchema.safeParse(candidate).success) {
      questions.push(candidate);
    }
  }
  return { questions, dropped: raw.length - questions.length };
}

// Vérifie la taille des leçons, appelle le modèle avec une sortie
// structurée et traduit les erreurs de l'API en messages pour l'admin.
async function callModel<T>({
  lessons,
  system,
  user,
  schema,
}: {
  lessons: GenerationLesson[];
  system: string;
  user: string;
  schema: z.ZodType<T>;
}): Promise<{ output: T; cost: number } | { error: string }> {
  const size = lessons.reduce((n, l) => n + l.content.length, 0);
  if (size === 0) return { error: "Les leçons choisies sont vides." };
  if (size > MAX_SOURCE_CHARS) {
    return {
      error: "Les leçons choisies sont trop longues. Choisis-en moins.",
    };
  }

  const client = new Anthropic();
  try {
    const response = await client.beta.messages.parse({
      model: QUIZ_GENERATION_MODEL,
      max_tokens: 16000,
      // Si le modèle refuse la demande, l'API la relance sur le modèle de
      // repli recommandé par Anthropic.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system,
      messages: [{ role: "user", content: user }],
      output_config: {
        effort: "medium",
        format: betaZodOutputFormat(schema),
      },
    });

    if (response.stop_reason === "refusal") {
      return { error: "Le modèle a refusé de générer ce contenu." };
    }
    if (response.stop_reason === "max_tokens" || !response.parsed_output) {
      return {
        error:
          "La réponse du modèle est incomplète. Réessaie avec moins de questions.",
      };
    }
    return {
      output: response.parsed_output as T,
      cost: usageCost(response.usage),
    };
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) {
      return { error: "Clé API Anthropic invalide." };
    }
    if (error instanceof Anthropic.RateLimitError) {
      return { error: "Trop de demandes. Réessaie dans une minute." };
    }
    if (error instanceof Anthropic.APIError) {
      // Crédit épuisé, service indisponible…
      console.error("Quiz generation failed", error.status, error.message);
      return {
        error: "La génération a échoué. Vérifie le crédit API, puis réessaie.",
      };
    }
    throw error;
  }
}

export async function generateQuestions({
  lessons,
  count,
  instructions,
}: {
  lessons: GenerationLesson[];
  count: number;
  instructions: string;
}): Promise<GenerationResult> {
  const res = await callModel({
    lessons,
    system: SYSTEM_PROMPT,
    user: buildUserMessage(lessons, count, instructions),
    schema: outputSchema,
  });
  if ("error" in res) return res;
  const result = keepValidQuestions(res.output.questions);
  if (result.questions.length === 0) {
    return { error: "Aucune question exploitable. Réessaie." };
  }
  return { ...result, cost: res.cost };
}

// --- Évaluations orales ---------------------------------------------------

const ORAL_SYSTEM_PROMPT = `Tu es un enseignant qui prépare une évaluation orale passée hors ligne (un oral avec l'enseignant ou une vidéo envoyée par l'étudiant) pour les étudiants d'une école d'enseignement islamique en ligne.

L'évaluation se note avec une grille de critères. Pour chaque critère, tu écris les questions ouvertes que l'enseignant posera pour l'évaluer, chacune avec la réponse attendue (ce que l'étudiant doit dire pour bien répondre). Un critère qui ne s'évalue pas par des questions (par exemple la qualité d'une récitation) n'a pas de question.

Selon la demande de l'enseignant :
- soit tu proposes la grille : 2 à 5 critères, chacun avec un libellé court, un descriptif d'une phrase de ce qui est attendu (montré à l'étudiant) et un barème ; le total fait 20 points ;
- soit l'enseignant te donne sa grille : tu la reprends telle quelle, dans le même ordre, et tu n'écris que les questions de chaque critère.
Tu écris aussi les consignes données à l'étudiant pour se préparer si l'enseignant les demande : ce qu'il doit réviser ou rendre et comment il sera évalué, sans révéler les questions. Sinon, laisse les consignes vides.

Règles :
- Appuie-toi uniquement sur le contenu des leçons fournies. N'ajoute aucune information, aucun avis ni aucune référence qui n'y figure pas.
- Les questions sont ouvertes (pas de QCM), claires, et vont de la restitution à la compréhension. Répartis-les entre les leçons.
- Les barèmes se donnent par demi-point (par exemple 4, 5 ou 7,5).
- Écris en français, en texte simple, sans Markdown. Conserve les termes arabes tels qu'ils sont écrits dans la leçon.`;

const oralOutputSchema = z.object({
  consignes: z.string(),
  criteres: z.array(
    z.object({
      libelle: z.string(),
      descriptif: z.string(),
      points: z.number(),
      questions: z.array(
        z.object({ question: z.string(), reponse: z.string() })
      ),
    })
  ),
});

export type OralQuestion = { question: string; answer: string };

export type GeneratedCriterion = {
  prompt: string;
  explanation: string;
  points: number;
  questions: OralQuestion[];
};

// `criteria` : la nouvelle grille si l'admin l'a demandée ; sinon, ses
// critères actuels dans le même ordre, avec seulement leurs questions.
export type OralGenerationResult =
  | {
      consignes: string | null;
      criteria: GeneratedCriterion[];
      cost: number;
    }
  | { error: string };

export type OralParts = { consignes: boolean; grille: boolean };

export type ExistingCriterion = { prompt: string; explanation: string };

function buildOralMessage(
  lessons: GenerationLesson[],
  count: number,
  parts: OralParts,
  existing: ExistingCriterion[],
  instructions: string
) {
  const grid = parts.grille
    ? "Propose la grille de critères."
    : `Voici ma grille, à reprendre telle quelle :\n${existing
        .map(
          (c, i) =>
            `${i + 1}. ${c.prompt}${c.explanation ? ` — ${c.explanation}` : ""}`
        )
        .join("\n")}`;
  const consignes = parts.consignes
    ? "Écris aussi les consignes pour l'étudiant."
    : "Laisse les consignes vides.";
  return `${lessonSources(lessons)}\n\nPrépare une évaluation orale sur ${aboutLessons(lessons)}, avec ${count} questions en tout, réparties entre les critères. ${grid}\n${consignes}${teacherInstructions(instructions)}`;
}

function cleanQuestions(raw: { question: string; reponse: string }[]) {
  return raw
    .map((q) => ({ question: q.question.trim(), answer: q.reponse.trim() }))
    .filter((q) => q.question);
}

// Garde le contenu exploitable. Nouvelle grille : critères non vides,
// barèmes au demi-point entre 0,5 et 100 (comme l'éditeur l'exige). Grille
// de l'admin : ses critères, dans l'ordre, avec les questions générées.
export function keepValidOral(
  raw: z.infer<typeof oralOutputSchema>,
  parts: OralParts,
  existing: ExistingCriterion[]
) {
  const consignes = parts.consignes ? raw.consignes.trim() || null : null;
  const criteria: GeneratedCriterion[] = parts.grille
    ? raw.criteres
        .map((c) => ({
          prompt: c.libelle.trim(),
          explanation: c.descriptif.trim(),
          points: c.points,
          questions: cleanQuestions(c.questions),
        }))
        .filter(
          (c) =>
            c.prompt &&
            isHalfPoint(c.points) &&
            c.points >= 0.5 &&
            c.points <= 100
        )
    : existing.map((c, i) => ({
        ...c,
        points: 0,
        questions: cleanQuestions(raw.criteres[i]?.questions ?? []),
      }));
  return { consignes, criteria };
}

export async function generateOral({
  lessons,
  count,
  parts,
  existing,
  instructions,
}: {
  lessons: GenerationLesson[];
  count: number;
  parts: OralParts;
  // Grille actuelle de l'admin, quand il ne demande pas d'en générer une.
  existing: ExistingCriterion[];
  instructions: string;
}): Promise<OralGenerationResult> {
  if (!parts.grille && existing.length === 0) {
    return { error: "Ajoute d'abord un critère, ou coche « La grille »." };
  }
  const res = await callModel({
    lessons,
    system: ORAL_SYSTEM_PROMPT,
    user: buildOralMessage(lessons, count, parts, existing, instructions),
    schema: oralOutputSchema,
  });
  if ("error" in res) return res;
  const result = keepValidOral(res.output, parts, existing);
  if (result.criteria.length === 0) {
    return { error: "La grille générée est inexploitable. Réessaie." };
  }
  if (result.criteria.every((c) => c.questions.length === 0)) {
    return { error: "Aucune question exploitable. Réessaie." };
  }
  return { ...result, cost: res.cost };
}
