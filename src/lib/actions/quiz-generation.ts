"use server";

import { and, asc, eq, inArray, isNotNull } from "drizzle-orm";
import { z } from "zod";

import { requireContributor } from "@/lib/auth/get-session";
import { db } from "@/lib/db";
import { ressources } from "@/lib/db/schema";
import {
  generateOral,
  generateQuestions,
  isQuizGenerationEnabled,
  MAX_QUESTIONS,
  MIN_QUESTIONS,
  type GenerationResult,
  type OralGenerationResult,
} from "@/lib/quiz-generation";

function textLessons(thematiqueId: string) {
  return and(
    eq(ressources.thematiqueId, thematiqueId),
    eq(ressources.type, "texte"),
    isNotNull(ressources.content)
  );
}

// Les leçons écrites de la thématique, que l'on peut donner au modèle.
export async function listQuizSources(thematiqueId: string) {
  await requireContributor();
  const rows = await db
    .select({
      id: ressources.id,
      title: ressources.title,
      content: ressources.content,
    })
    .from(ressources)
    .where(textLessons(thematiqueId))
    .orderBy(asc(ressources.orderIndex));
  return rows
    .filter((r) => r.content?.trim())
    .map((r) => ({
      id: r.id,
      title: r.title,
      words: r.content!.trim().split(/\s+/).length,
    }));
}

const generateSchema = z.object({
  thematiqueId: z.string().uuid(),
  ressourceIds: z
    .array(z.string().uuid())
    .min(1, "Choisis au moins une leçon."),
  count: z.number().int().min(MIN_QUESTIONS).max(MAX_QUESTIONS),
  instructions: z.string().max(500, "Consigne trop longue.").default(""),
});

async function selectedLessons(thematiqueId: string, ressourceIds: string[]) {
  const lessons = await db
    .select({ title: ressources.title, content: ressources.content })
    .from(ressources)
    .where(and(textLessons(thematiqueId), inArray(ressources.id, ressourceIds)))
    .orderBy(asc(ressources.orderIndex));
  return lessons.map((l) => ({ title: l.title, content: l.content ?? "" }));
}

export async function generateQuizQuestions(
  input: z.input<typeof generateSchema>
): Promise<GenerationResult> {
  await requireContributor();
  if (!isQuizGenerationEnabled()) {
    return { error: "La génération par IA n'est pas configurée." };
  }
  const parsed = generateSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { thematiqueId, ressourceIds, count, instructions } = parsed.data;

  return generateQuestions({
    lessons: await selectedLessons(thematiqueId, ressourceIds),
    count,
    instructions,
  });
}

const generateOralSchema = generateSchema.extend({
  consignes: z.boolean(),
  grille: z.boolean(),
  // Grille actuelle, quand l'admin ne demande pas d'en générer une.
  existing: z
    .array(
      z.object({
        prompt: z.string().trim().min(1).max(500),
        explanation: z.string().trim().max(2000),
      })
    )
    .max(20)
    .default([]),
});

// Préparation d'une évaluation orale : les questions à poser pour chaque
// critère, avec la réponse attendue, et, si l'admin les a cochées, les
// consignes et une nouvelle grille.
// Rien n'est enregistré : tout s'ajoute à l'éditeur pour être relu.
export async function generateOralPreparation(
  input: z.input<typeof generateOralSchema>
): Promise<OralGenerationResult> {
  await requireContributor();
  if (!isQuizGenerationEnabled()) {
    return { error: "La génération par IA n'est pas configurée." };
  }
  const parsed = generateOralSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { thematiqueId, ressourceIds, count, instructions } = parsed.data;

  return generateOral({
    lessons: await selectedLessons(thematiqueId, ressourceIds),
    count,
    parts: { consignes: parsed.data.consignes, grille: parsed.data.grille },
    existing: parsed.data.existing,
    instructions,
  });
}
