import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { History, Mic } from "lucide-react";

import { BackButton } from "@/components/public/back-button";
import { QuizAttempt } from "@/components/public/quiz-attempt";
import { Button } from "@/components/ui/button";
import { getContentAccess } from "@/lib/auth/content-access";
import { getCurrentProfile } from "@/lib/auth/get-session";
import { canSeeQuiz } from "@/lib/content-access";
import { getQuizForAttempt } from "@/lib/db/queries/quiz";
import {
  getAttemptStatus,
  getQuizScores,
} from "@/lib/db/queries/quiz-tentatives";
import { defaultDescription, siteOpenGraph } from "@/lib/metadata";
import {
  formatPoints,
  formatScore,
  formatLabel,
  isTeacherGraded,
  totalPoints,
  type QuizFormat,
} from "@/lib/quiz-grading";

type Props = {
  params: Promise<{ id: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const [found, access] = await Promise.all([
    getQuizForAttempt(id),
    getContentAccess(),
  ]);
  const quiz = found && canSeeQuiz(access, found.id) ? found : null;
  const title = quiz?.title ?? "Quiz";
  const description = quiz?.description ?? defaultDescription;
  return {
    title: `${title} — Taalib`,
    description,
    openGraph: { ...siteOpenGraph, title, description },
  };
}

export default async function QuizPage({ params }: Props) {
  const { id } = await params;

  const profile = await getCurrentProfile();
  if (!profile) redirect(`/login?next=/quiz/${id}`);

  const [quiz, access] = await Promise.all([
    getQuizForAttempt(id),
    getContentAccess(),
  ]);
  if (!quiz || !canSeeQuiz(access, quiz.id)) notFound();

  // Déjà tenté : un accès direct aux tentatives précédentes.
  const [scores, status] = await Promise.all([
    getQuizScores(profile.id, [quiz.id]),
    getAttemptStatus(quiz, profile.id),
  ]);
  const score = scores.get(quiz.id);
  const teacher = isTeacherGraded(quiz.format);

  return (
    <div className="animate-in fade-in duration-300">
      <BackButton />
      <nav className="mt-3 text-sm text-muted-foreground">
        <Link
          href={`/thematiques/${quiz.thematique.slug}`}
          className="hover:text-foreground"
        >
          {quiz.thematique.title}
        </Link>{" "}
        / <span className="text-foreground">{quiz.title}</span>
      </nav>

      <p className="mt-2 text-sm font-medium text-muted-foreground">
        {formatLabel(quiz.format)}
      </p>
      <h1 className="mt-1 font-heading text-3xl font-semibold tracking-tight">
        {quiz.title}
      </h1>
      {quiz.description && (
        <p className="mt-2 text-muted-foreground">{quiz.description}</p>
      )}
      {score && (
        <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
          <span>
            {teacher
              ? `${score.attemptsCount} session${score.attemptsCount > 1 ? "s" : ""} notée${score.attemptsCount > 1 ? "s" : ""}`
              : `${score.attemptsCount} tentative${score.attemptsCount > 1 ? "s" : ""}`}
            {score.correctedCount > 0 &&
              ` · meilleur score ${formatScore(score.bestScore, score.bestTotal)}`}
          </span>
          <Button
            variant="outline"
            size="sm"
            render={<Link href={`/quiz/${quiz.id}/historique`} />}
            nativeButton={false}
          >
            <History className="size-4" />
            {teacher ? "Voir mes résultats" : "Voir mes tentatives"}
          </Button>
        </div>
      )}
      {teacher ? (
        <TeacherGradedInfo
          format={quiz.format}
          passingScore={quiz.passingScore}
          passed={status.passed}
          criteria={quiz.questions.filter((q) => q.type === "critere_oral")}
        />
      ) : (
        <>
          {/* Quiz réussi : les tentatives restantes ne concernent plus l'étudiant. */}
          {status.left !== null &&
            status.left > 0 &&
            !status.passed &&
            !status.pending && (
              <p className="mt-2 text-sm text-muted-foreground">
                <span className="font-medium text-destructive">
                  {status.used === 0
                    ? `Ce quiz est limité à ${status.left} tentative${status.left > 1 ? "s" : ""}.`
                    : `Il te reste ${status.left} tentative${status.left > 1 ? "s" : ""}.`}
                </span>
                {quiz.hideCorrections &&
                  !status.passed &&
                  " La correction détaillée s'affichera quand tu auras réussi le quiz ou utilisé toutes tes tentatives."}
              </p>
            )}

          {/* Toujours monté : après l'envoi d'une copie, le rafraîchissement
              de la page garde la carte « Copie envoyée ». */}
          <QuizAttempt
              quizId={quiz.id}
              questions={quiz.questions.filter(
                (
                  q,
                ): q is typeof q & {
                  type: "qcm" | "vrai_faux" | "reponse_libre";
                } =>
                  q.type === "qcm" ||
                  q.type === "vrai_faux" ||
                  q.type === "reponse_libre",
              )}
              locked={status.left === 0}
              pendingCopy={status.pending}
            />
        </>
      )}
    </div>
  );
}

// Évaluation orale : elle se passe hors plateforme. L'élève voit ce qu'on attend
// de lui (les consignes sont la description du quiz) et la grille sur
// laquelle il sera noté — jamais les questions que l'enseignant prépare.
function TeacherGradedInfo({
  format,
  passingScore,
  passed,
  criteria,
}: {
  format: QuizFormat;
  passingScore: number;
  passed: boolean;
  criteria: {
    id: string;
    prompt: string;
    points: number;
    explanation: string | null;
    type: "critere_oral" | string;
  }[];
}) {

  const total = totalPoints(
    criteria.map((c) => ({ type: "critere_oral" as const, points: c.points })),
  );
  return (
    <div className="mt-8 flex flex-col gap-6">
      <div className="flex items-start gap-3 rounded-lg border bg-card p-4 text-sm">
        <Mic className="mt-0.5 size-5 shrink-0 text-chart-1" aria-hidden />
        <div>
          <p className="font-medium">
            {passed
              ? `${formatLabel(format)} réussie.`
              : "Cette évaluation se passe avec ton enseignant."}
          </p>
          {!passed && (
            <p className="mt-1 text-muted-foreground">
              Ton enseignant te donnera les modalités. Il faut {passingScore} %
              des points pour le réussir ; ta note apparaîtra ici une fois
              notée.
            </p>
          )}
        </div>
      </div>

      <section aria-labelledby="grille">
        <h2 id="grille" className="font-heading text-xl font-semibold">
          Grille de notation
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Noté sur {formatPoints(total)} points.
        </p>
        <ul className="mt-3 flex flex-col divide-y border">
          {criteria.map((c) => (
            <li key={c.id} className="flex items-start gap-4 p-4">
              <div className="min-w-0 flex-1">
                <p className="font-medium">{c.prompt}</p>
                {c.explanation && (
                  <p className="mt-1 text-sm text-muted-foreground">
                    {c.explanation}
                  </p>
                )}
              </div>
              <p className="shrink-0 text-sm font-semibold tabular-nums">
                {formatPoints(c.points)} pt{c.points > 1 ? "s" : ""}
              </p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
