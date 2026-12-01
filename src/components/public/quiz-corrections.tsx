import { CheckCircle2, CircleDot, XCircle } from "lucide-react";

import type { QuizCorrection } from "@/lib/db/queries/quiz-tentatives";
import { formatPoints, isAutoGraded } from "@/lib/quiz-grading";
import { cn } from "@/lib/utils";

// Correction question par question. Un QCM est juste ou faux ; une réponse
// libre et un critère d'oral ont une note sur leur barème, un commentaire et
// le corrigé (ou le descriptif du critère).
export function QuizCorrections({
  corrections,
}: {
  corrections: QuizCorrection[];
}) {
  return (
    <div className="flex flex-col gap-4">
      {corrections.map((correction, index) =>
        isAutoGraded(correction.type) ? (
          <ChoiceCorrection
            key={correction.questionId}
            correction={correction}
            index={index}
          />
        ) : (
          <GradedCorrection
            key={correction.questionId}
            correction={correction}
            index={index}
          />
        )
      )}
    </div>
  );
}

function ChoiceCorrection({
  correction,
  index,
}: {
  correction: QuizCorrection;
  index: number;
}) {
  const correctIds = new Set(
    correction.choix.filter((c) => c.isCorrect).map((c) => c.id)
  );
  const isCorrect =
    correction.selectedChoixIds.length === correctIds.size &&
    correction.selectedChoixIds.every((id) => correctIds.has(id));
  return (
    <div className="border p-4">
      <div className="flex items-start gap-2">
        {isCorrect ? (
          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />
        ) : (
          <XCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
        )}
        <p className="font-medium">
          {index + 1}. {correction.prompt}
        </p>
      </div>
      <ul className="mt-2 ml-6 flex flex-col gap-1 text-sm">
        {correction.choix.map((choix) => {
          const wasSelected = correction.selectedChoixIds.includes(choix.id);
          return (
            <li
              key={choix.id}
              className={cn(
                "text-muted-foreground",
                choix.isCorrect && "font-medium text-emerald-600",
                wasSelected && !choix.isCorrect && "text-destructive"
              )}
            >
              {wasSelected ? "→ " : ""}
              {choix.label}
            </li>
          );
        })}
      </ul>
      {correction.explanation && (
        <p className="mt-2 text-sm text-muted-foreground">
          {correction.explanation}
        </p>
      )}
    </div>
  );
}

function GradedCorrection({
  correction,
  index,
}: {
  correction: QuizCorrection;
  index: number;
}) {
  const awarded = correction.awardedPoints;
  const isCriterion = correction.type === "critere_oral";
  return (
    <div className="border p-4">
      <div className="flex items-start gap-2">
        <CircleDot className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <p className="flex-1 font-medium">
          {index + 1}. {correction.prompt}
        </p>
        <p className="shrink-0 text-sm font-semibold tabular-nums">
          {awarded === null ? "–" : formatPoints(awarded)}/
          {formatPoints(correction.points)}
        </p>
      </div>
      {!isCriterion && (
        <div className="mt-2 ml-6 text-sm">
          <p className="text-xs font-medium text-muted-foreground">
            Ta réponse
          </p>
          <p className="mt-0.5 whitespace-pre-wrap">
            {correction.answer ?? (
              <span className="text-muted-foreground italic">Sans réponse</span>
            )}
          </p>
        </div>
      )}
      {correction.comment && (
        <p className="mt-2 ml-6 text-sm">
          <span className="font-medium">Commentaire : </span>
          {correction.comment}
        </p>
      )}
      {correction.explanation && (
        <p className="mt-2 ml-6 text-sm text-muted-foreground">
          {isCriterion ? "" : "Corrigé : "}
          {correction.explanation}
        </p>
      )}
    </div>
  );
}
