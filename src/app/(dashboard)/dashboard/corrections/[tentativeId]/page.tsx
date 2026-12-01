import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Breadcrumbs } from "@/components/dashboard/breadcrumbs";
import { GradingForm } from "@/components/dashboard/grading-form";
import { QuizCorrections } from "@/components/public/quiz-corrections";
import { getCurrentProfile } from "@/lib/auth/get-session";
import { getCopyForGrading } from "@/lib/db/queries/corrections";
import { buildCorrections } from "@/lib/db/queries/quiz-tentatives";
import { formatScore, isAutoGraded } from "@/lib/quiz-grading";

export const metadata: Metadata = { title: "Corriger une copie" };

type Props = {
  params: Promise<{ tentativeId: string }>;
};

// Une copie : la partie corrigée automatiquement en résumé, puis chaque
// réponse libre à noter. Une copie déjà corrigée s'affiche telle que l'élève
// la voit.
export default async function CorrectionPage({ params }: Props) {
  const profile = await getCurrentProfile();
  if (profile?.role !== "admin") notFound();

  const { tentativeId } = await params;
  const copy = await getCopyForGrading(tentativeId);
  if (!copy) notFound();
  const { tentative, questions } = copy;
  const student = tentative.user.fullName ?? tentative.user.email;

  const corrections = buildCorrections(
    questions,
    tentative.reponses,
    tentative.reponsesNotees
  );
  const auto = corrections.filter((c) => isAutoGraded(c.type));
  const autoRight = auto.filter((c) => c.awardedPoints === c.points).length;
  const answers = new Map(
    tentative.reponsesNotees.map((n) => [n.questionId, n.answer])
  );
  const pending = tentative.status === "a_corriger";

  return (
    <div className="max-w-3xl">
      <Breadcrumbs
        items={[
          { label: "Corrections", href: "/dashboard/corrections" },
          { label: student },
        ]}
      />
      <h1 className="font-heading text-2xl font-semibold tracking-tight">
        {tentative.quiz.title}
      </h1>
      <p className="mt-1 text-sm text-muted-foreground">
        {student} · {tentative.quiz.thematique.title} · envoyée le{" "}
        {tentative.completedAt.toLocaleString("fr-FR", {
          dateStyle: "medium",
          timeStyle: "short",
        })}{" "}
        · seuil de réussite : {tentative.quiz.passingScore} %
      </p>

      {pending ? (
        <>
          {auto.length > 0 && (
            <p className="mt-6 border bg-muted/40 p-4 text-sm">
              Partie corrigée automatiquement : {autoRight}/{auto.length}{" "}
              question{auto.length > 1 ? "s" : ""} juste
              {autoRight > 1 ? "s" : ""}, soit{" "}
              {formatScore(
                tentative.score,
                auto.reduce((sum, c) => sum + c.points, 0)
              )}{" "}
              points.
            </p>
          )}
          <div className="mt-6">
            <GradingForm
              target={{
                kind: "copy",
                tentativeId: tentative.id,
                autoScore: tentative.score,
                total: tentative.totalPoints,
              }}
              items={questions
                .filter((q) => q.type === "reponse_libre")
                .map((q) => ({
                  id: q.id,
                  prompt: q.prompt,
                  points: q.points,
                  explanation: q.explanation,
                  answer: answers.get(q.id) ?? null,
                }))}
              doneHref="/dashboard/corrections"
            />
          </div>
        </>
      ) : (
        <>
          <p className="mt-6 border bg-muted/40 p-4 text-sm">
            Copie corrigée :{" "}
            <span className="font-semibold">
              {formatScore(tentative.score, tentative.totalPoints)}
            </span>
            {tentative.gradedAt &&
              ` le ${tentative.gradedAt.toLocaleDateString("fr-FR", { dateStyle: "medium" })}`}
            .
            {tentative.comment && (
              <span className="mt-2 block">Commentaire : {tentative.comment}</span>
            )}
          </p>
          <div className="mt-6">
            <QuizCorrections corrections={corrections} />
          </div>
        </>
      )}
    </div>
  );
}
