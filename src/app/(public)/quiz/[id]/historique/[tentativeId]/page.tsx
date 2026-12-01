import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { BackButton } from "@/components/public/back-button";
import { QuizCorrections } from "@/components/public/quiz-corrections";
import { getCurrentProfile } from "@/lib/auth/get-session";
import {
  getAttemptStatus,
  getTentativeDetail,
} from "@/lib/db/queries/quiz-tentatives";
import { formatScore, isTeacherGraded } from "@/lib/quiz-grading";

type Props = {
  params: Promise<{ id: string; tentativeId: string }>;
};

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default async function QuizTentativeDetailPage({ params }: Props) {
  const { id, tentativeId } = await params;

  const profile = await getCurrentProfile();
  if (!profile) redirect(`/login?next=/quiz/${id}/historique/${tentativeId}`);

  const detail = await getTentativeDetail(tentativeId, profile.id);
  if (!detail || detail.tentative.quizId !== id) notFound();

  const { tentative, corrections } = detail;
  const status = await getAttemptStatus(tentative.quiz, profile.id);
  const pending = tentative.status === "a_corriger";
  const teacher = isTeacherGraded(tentative.quiz.format);
  // Une copie en attente ne montre rien de plus que les réponses données ;
  // une session d'oral montre toujours sa grille.
  const showCorrections = !pending && (teacher || status.showCorrections);

  return (
    <div className="animate-in fade-in duration-300">
      <BackButton />
      <nav className="mt-3 text-sm text-muted-foreground">
        <Link href={`/quiz/${id}`} className="hover:text-foreground">
          {tentative.quiz.title}
        </Link>{" "}
        /{" "}
        <Link href={`/quiz/${id}/historique`} className="hover:text-foreground">
          Historique
        </Link>{" "}
        /{" "}
        <span className="text-foreground">
          {new Date(tentative.completedAt).toLocaleDateString("fr-FR")}
        </span>
      </nav>

      <div className="mt-4 rounded-lg border p-4">
        <p className="font-heading text-2xl font-semibold">
          {pending
            ? "En correction"
            : formatScore(tentative.score, tentative.totalPoints)}
        </p>
        <p className="text-sm text-muted-foreground">
          {teacher ? "Notée le " : "Tentative du "}
          {new Date(tentative.completedAt).toLocaleString("fr-FR", {
            dateStyle: "medium",
            timeStyle: "short",
          })}
        </p>
      </div>

      {tentative.comment && !pending && (
        <p className="mt-4 rounded-lg border bg-muted/40 p-4 text-sm">
          <span className="font-medium">Commentaire de ton enseignant : </span>
          {tentative.comment}
        </p>
      )}

      <div className="mt-6">
        {pending ? (
          <p className="text-sm text-muted-foreground">
            Ton enseignant corrige tes réponses rédigées : ta note et la
            correction apparaîtront ici.
          </p>
        ) : showCorrections ? (
          <QuizCorrections corrections={corrections} />
        ) : (
          <p className="text-sm text-muted-foreground">
            La correction détaillée sera disponible quand tu auras réussi le
            quiz ou utilisé toutes tes tentatives.
          </p>
        )}
      </div>
    </div>
  );
}
