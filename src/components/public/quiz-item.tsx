import Link from "next/link";
import { HelpCircle, Hourglass } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { isPassing } from "@/lib/quiz-attempts";
import {
  formatScore,
  isTeacherGraded,
  formatLabel,
  type QuizFormat,
} from "@/lib/quiz-grading";

export function QuizItem({
  id,
  title,
  description,
  questionCount,
  format = "ecrit",
  passingScore,
  score,
  locked = false,
}: {
  id: string;
  title: string;
  description: string | null;
  questionCount: number;
  passingScore: number;
  format?: QuizFormat;
  score?: {
    lastScore: number;
    lastTotal: number;
    bestScore: number;
    bestTotal: number;
    attemptsCount: number;
    correctedCount: number;
    pendingCount: number;
  };
  // Pas encore débloqué : titre seulement, sans lien.
  locked?: boolean;
}) {
  if (locked) {
    return (
      <div className="border border-dashed bg-muted p-4">
        <span className="inline-flex items-center gap-1.5 font-medium text-locked-foreground">
          <HelpCircle className="size-3.5" />
          {title}
        </span>
        <p className="mt-3 flex items-center gap-1.5 text-xs text-locked-foreground">
          <Hourglass className="size-3.5 shrink-0" />
          À venir : ton enseignant l&apos;ouvrira au fil des cours
        </p>
      </div>
    );
  }

  const graded = !!score && score.correctedCount > 0;
  const passed =
    graded && isPassing(score.bestScore, score.bestTotal, passingScore);
  const teacher = isTeacherGraded(format);

  return (
    <Link
      href={`/quiz/${id}`}
      className="block border p-4 transition-colors hover:bg-muted"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-medium">
          <HelpCircle className="size-3.5 text-muted-foreground" />
          {title}
        </span>
        <Badge
          variant={graded ? "default" : "outline"}
          className={cn(
            graded &&
              (passed
                ? "bg-emerald-600 text-white dark:bg-emerald-500"
                : "bg-destructive text-white")
          )}
        >
          {graded
            ? formatScore(score.bestScore, score.bestTotal)
            : score && score.pendingCount > 0
              ? "En correction"
              : teacher
                ? "À préparer"
                : "Non commencé"}
        </Badge>
      </div>
      {description && (
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      )}
      <p className="mt-2 text-xs text-muted-foreground">
        {teacher
          ? formatLabel(format)
          : `${formatLabel(format)} · ${questionCount} question${questionCount > 1 ? "s" : ""}`}
        {!teacher && score && score.attemptsCount > 1
          ? ` · ${score.attemptsCount} tentatives`
          : ""}
      </p>
    </Link>
  );
}
