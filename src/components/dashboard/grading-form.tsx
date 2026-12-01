"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { gradeCopy, recordOralSession } from "@/lib/actions/quiz-corrections";
import {
  formatPoints,
  isHalfPoint,
  roundPoints,
} from "@/lib/quiz-grading";

// Ce que l'admin note : une réponse libre (avec la réponse de l'élève) ou un
// critère de la grille d'un oral.
export type GradedItem = {
  id: string;
  prompt: string;
  points: number;
  // Corrigé d'une réponse libre, descriptif d'un critère.
  explanation: string | null;
  // Réponse de l'élève (copie) ; undefined pour un critère.
  answer?: string | null;
  // Critère d'oral : les questions préparées par l'admin, jamais montrées à
  // l'élève.
  preparation?: string | null;
};

type Target =
  // `autoScore` : points déjà obtenus aux QCM ; `total` : barème de la copie.
  | { kind: "copy"; tentativeId: string; autoScore: number; total: number }
  | { kind: "oral"; quizId: string; userId: string };

export function GradingForm({
  target,
  items,
  doneHref,
}: {
  target: Target;
  items: GradedItem[];
  // Où revenir une fois la note enregistrée.
  doneHref: string;
}) {
  const router = useRouter();
  const [points, setPoints] = useState<Record<string, string>>({});
  const [comments, setComments] = useState<Record<string, string>>({});
  const [comment, setComment] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const parsed = items.map((item) => {
    const raw = points[item.id];
    const value = raw === undefined || raw === "" ? null : Number(raw);
    const valid =
      value !== null &&
      isHalfPoint(value) &&
      value >= 0 &&
      value <= item.points;
    return { item, value, valid };
  });
  const manual = roundPoints(
    parsed.reduce((sum, p) => sum + (p.valid ? p.value! : 0), 0)
  );
  const base = target.kind === "copy" ? target.autoScore : 0;
  const max = roundPoints(items.reduce((sum, i) => sum + i.points, 0));
  const complete = parsed.every((p) => p.valid);

  function submit() {
    setError(null);
    if (!complete) {
      setError(
        "Note chaque élément entre 0 et son barème, au demi-point (ex. 2,5)."
      );
      return;
    }
    const grades = parsed.map((p) => ({
      questionId: p.item.id,
      points: p.value!,
      comment: comments[p.item.id],
    }));
    startTransition(async () => {
      const result =
        target.kind === "copy"
          ? await gradeCopy({
              tentativeId: target.tentativeId,
              grades,
              comment,
            })
          : await recordOralSession({
              quizId: target.quizId,
              userId: target.userId,
              grades,
              comment,
            });
      if ("error" in result) {
        setError(result.error);
        return;
      }
      toast.success(
        `Note enregistrée : ${formatPoints(result.score)}/${formatPoints(result.total)}.`
      );
      router.push(doneHref);
    });
  }

  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="notation">
        <h2 id="notation" className="font-heading text-lg font-semibold">
          {target.kind === "copy" ? "Réponses à corriger" : "Grille de notation"}
        </h2>
        <ul className="mt-3 flex flex-col gap-3">
          {parsed.map(({ item, value, valid }, index) => (
            <li key={item.id} className="border p-4">
              <div className="flex flex-wrap items-start gap-4">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    {index + 1}. {item.prompt}
                  </p>
                  {item.explanation && (
                    <p className="mt-1 text-sm text-muted-foreground">
                      {target.kind === "copy" ? "Corrigé : " : ""}
                      {item.explanation}
                    </p>
                  )}
                </div>
                <label className="flex shrink-0 items-center gap-2 text-sm">
                  <Input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    max={item.points}
                    step={0.5}
                    value={points[item.id] ?? ""}
                    onChange={(e) =>
                      setPoints((prev) => ({
                        ...prev,
                        [item.id]: e.target.value,
                      }))
                    }
                    aria-label={`Note de « ${item.prompt} »`}
                    aria-invalid={value !== null && !valid}
                    className="w-20"
                  />
                  <span className="text-muted-foreground tabular-nums">
                    / {formatPoints(item.points)}
                  </span>
                </label>
              </div>
              {item.preparation && (
                <div className="mt-3 rounded-md border border-dashed p-3 text-sm">
                  <p className="text-xs font-medium text-muted-foreground">
                    Tes questions (privées)
                  </p>
                  <p className="mt-1 whitespace-pre-wrap">{item.preparation}</p>
                </div>
              )}
              {item.answer !== undefined && (
                <div className="mt-3 rounded-md bg-muted/50 p-3 text-sm">
                  <p className="text-xs font-medium text-muted-foreground">
                    Réponse de l&apos;élève
                  </p>
                  <p className="mt-1 whitespace-pre-wrap">
                    {item.answer || (
                      <span className="italic text-muted-foreground">
                        Sans réponse
                      </span>
                    )}
                  </p>
                </div>
              )}
              <Input
                value={comments[item.id] ?? ""}
                onChange={(e) =>
                  setComments((prev) => ({ ...prev, [item.id]: e.target.value }))
                }
                placeholder="Commentaire pour l'élève (facultatif)"
                aria-label={`Commentaire sur « ${item.prompt} »`}
                className="mt-3"
              />
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="commentaire">
        <h2 id="commentaire" className="font-heading text-lg font-semibold">
          Commentaire général
        </h2>
        <Textarea
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder="Montré à l'élève avec sa note (facultatif)"
          rows={3}
          className="mt-3"
        />
      </section>

      <div className="sticky bottom-0 z-10 flex flex-wrap items-center gap-3 border-t bg-background py-3">
        <Button type="button" onClick={submit} loading={isPending}>
          {target.kind === "copy" ? "Valider la copie" : "Enregistrer la note"}
        </Button>
        <span className="text-sm tabular-nums text-muted-foreground">
          Note : {formatPoints(base + manual)}/
          {formatPoints(target.kind === "copy" ? target.total : max)}
        </span>
        {error && <FieldError>{error}</FieldError>}
      </div>
    </div>
  );
}
