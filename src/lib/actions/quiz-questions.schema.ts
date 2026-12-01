import { z } from "zod";

import { isHalfPoint } from "@/lib/quiz-grading";

// `id` : celui de la base, pour mettre à jour un élément existant au lieu de
// le recréer (et garder les réponses des élèves qui s'y rattachent).
export const choixSchema = z.object({
  id: z.string().uuid().optional(),
  label: z.string().trim().min(1, "Chaque choix doit avoir un intitulé."),
  isCorrect: z.boolean(),
});

const pointsSchema = z
  .number()
  .min(0.5, "Le barème est d'au moins 0,5 point.")
  .max(100, "Le barème est de 100 points au plus.")
  .refine(isHalfPoint, "Le barème se donne au demi-point.");

export const questionSchema = z
  .object({
    id: z.string().uuid().optional(),
    prompt: z.string().trim().min(1, "Chaque question doit avoir un énoncé."),
    type: z.enum([
      "qcm",
      "vrai_faux",
      "reponse_libre",
      "critere_oral",
    ]),
    explanation: z.string().trim().optional(),
    // Critère d'oral : questions privées de l'admin.
    preparation: z.string().trim().max(20000).optional(),
    // Absent des anciens brouillons : 1 point.
    points: z.number().optional(),
    choix: z.array(choixSchema),
  })
  .superRefine((q, ctx) => {
    const withChoices = q.type === "qcm" || q.type === "vrai_faux";
    if (withChoices) {
      if (q.choix.length < 2) {
        ctx.addIssue({
          code: "custom",
          message: "Chaque question doit avoir au moins 2 choix.",
        });
      } else if (!q.choix.some((c) => c.isCorrect)) {
        ctx.addIssue({
          code: "custom",
          message: "Chaque question doit avoir au moins une bonne réponse.",
        });
      } else if (
        q.type === "vrai_faux" &&
        q.choix.filter((c) => c.isCorrect).length !== 1
      ) {
        ctx.addIssue({
          code: "custom",
          message:
            "Une question Vrai/Faux doit avoir exactement une bonne réponse.",
        });
      }
    }
    // Seules la réponse libre et le critère ont un barème ; un QCM ou un
    // Vrai/Faux vaut toujours 1 point.
    if (!withChoices) {
      const result = pointsSchema.safeParse(q.points ?? 1);
      if (!result.success) {
        ctx.addIssue({ code: "custom", message: result.error.issues[0].message });
      }
    }
  })
  .transform((q) => ({
    ...q,
    points: q.type === "qcm" || q.type === "vrai_faux" ? 1 : (q.points ?? 1),
    preparation: q.type === "critere_oral" ? q.preparation : undefined,
    // Seuls les QCM et Vrai/Faux ont des choix.
    choix: q.type === "qcm" || q.type === "vrai_faux" ? q.choix : [],
  }));

export const questionsSchema = z
  .array(questionSchema)
  .min(1, "Ajoutez au moins une question.");

const WRITTEN_TYPES = new Set(["qcm", "vrai_faux", "reponse_libre"]);
const TEACHER_TYPES = new Set(["critere_oral"]);

// Les types de question permis dépendent du format : un contrôle des
// connaissances n'a pas de grille, une évaluation orale n'a que sa grille.
// null si tout va bien.
export function checkQuestionsForFormat(
  format: "ecrit" | "oral",
  questions: { type: string }[]
): string | null {
  if (format === "ecrit") {
    const index = questions.findIndex((q) => !WRITTEN_TYPES.has(q.type));
    return index === -1
      ? null
      : `Question ${index + 1} : ce type n'existe que pour une évaluation orale.`;
  }
  const index = questions.findIndex((q) => !TEACHER_TYPES.has(q.type));
  if (index !== -1) {
    return `Question ${index + 1} : une évaluation orale n'a que des critères de notation.`;
  }
  if (!questions.some((q) => q.type === "critere_oral")) {
    return "Ajoutez au moins un critère à la grille de notation.";
  }
  return null;
}
