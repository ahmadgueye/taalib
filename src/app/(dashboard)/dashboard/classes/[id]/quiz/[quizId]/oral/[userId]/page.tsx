import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Breadcrumbs } from "@/components/dashboard/breadcrumbs";
import { GradingForm } from "@/components/dashboard/grading-form";
import { Badge } from "@/components/ui/badge";
import { getCurrentProfile } from "@/lib/auth/get-session";
import { getClassById, getClassMembers } from "@/lib/db/queries/classes";
import { getOralForStudent } from "@/lib/db/queries/corrections";
import { isPassing } from "@/lib/quiz-attempts";
import {
  formatPoints,
  formatScore,
  isTeacherGraded,
  formatLabel,
} from "@/lib/quiz-grading";

export const metadata: Metadata = { title: "Noter une évaluation orale" };

type Props = {
  params: Promise<{ id: string; quizId: string; userId: string }>;
};

// Noter une évaluation orale passée hors plateforme : la grille, avec sous
// chaque critère les questions préparées, puis l'historique des sessions. Chaque enregistrement crée une nouvelle session.
export default async function OralGradingPage({ params }: Props) {
  const profile = await getCurrentProfile();
  if (profile?.role !== "admin") notFound();

  const { id, quizId, userId } = await params;
  const [classe, members, oral] = await Promise.all([
    getClassById(id),
    getClassMembers(id),
    getOralForStudent(quizId, userId),
  ]);
  if (
    !classe ||
    !oral ||
    !isTeacherGraded(oral.quiz.format) ||
    !members.some((m) => m.userId === userId)
  ) {
    notFound();
  }
  const { quiz, student, sessions } = oral;
  const studentName = student.fullName ?? student.email;

  const questionsById = new Map(quiz.questions.map((q) => [q.id, q]));
  const criteria = quiz.questions.filter((q) => q.type === "critere_oral");
  const passed = sessions.some((s) =>
    isPassing(s.score, s.totalPoints, quiz.passingScore)
  );
  const back = `/dashboard/classes/${classe.id}/quiz/${quiz.id}`;

  return (
    <div className="max-w-3xl">
      <Breadcrumbs
        items={[
          { label: "Classes", href: "/dashboard/classes" },
          { label: classe.name, href: `/dashboard/classes/${classe.id}` },
          { label: quiz.title, href: back },
          { label: studentName },
        ]}
      />
      <h1 className="font-heading text-2xl font-semibold tracking-tight">
        {formatLabel(quiz.format)} — {studentName}
      </h1>
      <p className="mt-1 text-sm text-muted-foreground">
        {quiz.title} · {quiz.thematique.title} · seuil de réussite :{" "}
        {quiz.passingScore} %
        {passed && (
          <Badge className="ml-2 bg-emerald-600 text-white dark:bg-emerald-500">
            Réussi
          </Badge>
        )}
      </p>
      {quiz.description && (
        <p className="mt-4 border bg-muted/40 p-4 text-sm whitespace-pre-wrap">
          <span className="font-medium">Consignes données à l&apos;élève : </span>
          {quiz.description}
        </p>
      )}

      <div className="mt-6">
        <GradingForm
          target={{ kind: "oral", quizId: quiz.id, userId }}
          items={criteria.map((q) => ({
            id: q.id,
            prompt: q.prompt,
            points: q.points,
            explanation: q.explanation,
            preparation: q.preparation,
          }))}
          doneHref={back}
        />
      </div>

      {sessions.length > 0 && (
        <section aria-labelledby="sessions" className="mt-10">
          <h2 id="sessions" className="font-heading text-lg font-semibold">
            Sessions précédentes
          </h2>
          <ul className="mt-3 flex flex-col gap-3">
            {sessions.map((s) => {
              const ok = isPassing(s.score, s.totalPoints, quiz.passingScore);
              return (
                <li key={s.id} className="border p-4 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-muted-foreground">
                      {s.completedAt.toLocaleDateString("fr-FR", {
                        dateStyle: "long",
                      })}
                    </span>
                    <Badge
                      className={
                        ok
                          ? "bg-emerald-600 text-white dark:bg-emerald-500"
                          : "bg-destructive text-white"
                      }
                    >
                      {formatScore(s.score, s.totalPoints)}
                    </Badge>
                  </div>
                  <ul className="mt-2 flex flex-col gap-1">
                    {s.reponsesNotees.map((n) => {
                      const q = questionsById.get(n.questionId);
                      if (!q) return null;
                      return (
                        <li key={n.questionId}>
                          {q.prompt} : {formatPoints(n.points ?? 0)}/
                          {formatPoints(q.points)}
                          {n.comment && (
                            <span className="text-muted-foreground">
                              {" "}
                              — {n.comment}
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                  {s.comment && (
                    <p className="mt-2 text-muted-foreground">{s.comment}</p>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
