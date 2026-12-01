"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Hourglass } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { QuizCorrections } from "@/components/public/quiz-corrections";
import { QuizResultCard } from "@/components/public/quiz-result-card";
import {
  submitQuizAttempt,
  type SubmitQuizResult,
} from "@/lib/actions/quiz-tentatives";
import { formatPoints } from "@/lib/quiz-grading";
import { cn } from "@/lib/utils";

type Choix = { id: string; label: string };
type Question = {
  id: string;
  prompt: string;
  type: "qcm" | "vrai_faux" | "reponse_libre";
  points: number;
  choix: Choix[];
};

type QuizResult = Extract<SubmitQuizResult, { score: number }>;
// L'aperçu du dashboard n'a pas de seuil de réussite : pas de verdict.
type ResultView = Omit<QuizResult, "passingScore"> & {
  passingScore: number | null;
};

export function QuizAttempt({
  quizId,
  questions,
  previewGrade,
  locked = false,
  pendingCopy = false,
}: {
  quizId: string;
  questions: Question[];
  // Plus de tentative : le résultat de la dernière reste affiché s'il vient
  // d'être obtenu, sinon un message remplace le quiz.
  locked?: boolean;
  // Une copie attend sa correction : pas de nouvelle tentative d'ici là.
  pendingCopy?: boolean;
  // Aperçu du dashboard : corrige sur place, sans rien enregistrer.
  previewGrade?: (
    answers: Map<string, Set<string>>,
    texts: Map<string, string>
  ) => Pick<QuizResult, "score" | "total" | "pending" | "corrections">;
}) {
  const [answers, setAnswers] = useState<Record<string, Set<string>>>({});
  // Réponses libres, corrigées par l'enseignant.
  const [texts, setTexts] = useState<Record<string, string>>({});
  const [result, setResult] = useState<ResultView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState<Set<string>>(new Set());
  const [isPending, startTransition] = useTransition();
  const questionRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const resultRef = useRef<HTMLDivElement | null>(null);
  const router = useRouter();

  // Le bouton Valider est en bas du quiz : on remonte au résultat, affiché à
  // la place des questions.
  useEffect(() => {
    if (result)
      resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [result]);

  const isAnswered = (q: Question) =>
    q.type === "reponse_libre"
      ? (texts[q.id]?.trim().length ?? 0) > 0
      : (answers[q.id]?.size ?? 0) > 0;
  const answeredCount = questions.filter(isAnswered).length;

  function clearMissing(questionId: string) {
    setMissing((prev) => {
      if (!prev.has(questionId)) return prev;
      const next = new Set(prev);
      next.delete(questionId);
      return next;
    });
  }

  function toggleChoix(questionId: string, choixId: string) {
    clearMissing(questionId);
    setAnswers((prev) => {
      const next = new Set(prev[questionId] ?? []);
      if (next.has(choixId)) next.delete(choixId);
      else next.add(choixId);
      return { ...prev, [questionId]: next };
    });
  }

  function setText(questionId: string, value: string) {
    clearMissing(questionId);
    setTexts((prev) => ({ ...prev, [questionId]: value }));
  }

  // Vrai/faux : une seule réponse possible.
  function selectChoix(questionId: string, choixId: string) {
    clearMissing(questionId);
    setAnswers((prev) => ({ ...prev, [questionId]: new Set([choixId]) }));
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    const unanswered = questions.filter((q) => !isAnswered(q));
    if (unanswered.length > 0) {
      setMissing(new Set(unanswered.map((q) => q.id)));
      setError(
        unanswered.length === 1
          ? "Il reste 1 question sans réponse."
          : `Il reste ${unanswered.length} questions sans réponse.`
      );
      questionRefs.current[unanswered[0].id]?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
      return;
    }

    if (previewGrade) {
      const graded = previewGrade(
        new Map(Object.entries(answers)),
        new Map(Object.entries(texts))
      );
      setResult({
        ...graded,
        tentativeId: "",
        showCorrections: true,
        attemptsLeft: null,
        passed: false,
        attemptPassed: false,
        passingScore: null,
      });
      return;
    }

    startTransition(async () => {
      const payload = questions.map((q) => ({
        questionId: q.id,
        choixIds: [...(answers[q.id] ?? [])],
        ...(q.type === "reponse_libre" ? { text: texts[q.id] ?? "" } : {}),
      }));
      const res = await submitQuizAttempt(quizId, payload);
      if ("error" in res) {
        setError(res.error);
        return;
      }
      setResult(res);
      // Met à jour le résumé des tentatives en haut de la page.
      router.refresh();
    });
  }

  function restart() {
    setAnswers({});
    setTexts({});
    setResult(null);
    setError(null);
    setMissing(new Set());
  }

  if (result) {
    return (
      <div ref={resultRef} className="mt-8 scroll-mt-24">
        <QuizResultCard
          score={result.score}
          total={result.total}
          pending={result.pending}
          passingScore={result.passingScore}
          attemptPassed={result.attemptPassed}
          quizPassed={result.passed}
          attemptsLeft={result.attemptsLeft}
        />

        <div className="mt-4 flex flex-wrap gap-3">
          {/* Une copie en correction bloque une nouvelle tentative (sauf
              dans l'aperçu). */}
          {result.attemptsLeft !== 0 && (!result.pending || previewGrade) && (
            <Button variant="outline" onClick={restart}>
              Recommencer
            </Button>
          )}
          {!previewGrade && (
            <Button
              variant="ghost"
              render={<Link href={`/quiz/${quizId}/historique`} />}
              nativeButton={false}
            >
              Voir l&apos;historique
            </Button>
          )}
        </div>
        <div className="mt-6">
          {result.showCorrections ? (
            <QuizCorrections corrections={result.corrections} />
          ) : result.pending ? (
            <p className="text-sm text-muted-foreground">
              Ta note et la correction apparaîtront dans ton historique dès que
              ton enseignant aura corrigé ta copie.
            </p>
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

  if (pendingCopy) {
    return (
      <div className="mt-8 flex items-start gap-3 rounded-lg border p-4 text-sm">
        <Hourglass className="mt-0.5 size-4 shrink-0 text-chart-1" aria-hidden />
        <div>
          <p className="font-medium">Ta copie est en cours de correction.</p>
          <p className="mt-1 text-muted-foreground">
            Ton enseignant corrige tes réponses rédigées. Tu pourras voir ta
            note dans ton historique, puis recommencer si besoin.
          </p>
        </div>
      </div>
    );
  }

  if (locked) {
    return (
      <div className="mt-8 rounded-lg border p-4 text-sm">
        <p className="font-medium">
          Tu as utilisé toutes tes tentatives pour ce quiz.
        </p>
        <p className="mt-1 text-muted-foreground">
          Si tu as besoin d&apos;une tentative supplémentaire, demande-la à ton
          enseignant.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="mt-8 flex flex-col gap-6">
      {/* Reste visible au défilement, sous l'en-tête du site (ou en haut du
          dialogue de l'aperçu du dashboard). */}
      <div
        className={cn(
          "sticky z-20 flex items-center gap-3 border-b py-2 text-sm text-muted-foreground backdrop-blur",
          previewGrade ? "top-0 bg-popover" : "top-16 bg-background/95"
        )}
        aria-live="polite"
      >
        <span className="shrink-0 tabular-nums">
          {answeredCount}/{questions.length} répondues
        </span>
        <div
          className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={questions.length}
          aria-valuenow={answeredCount}
          aria-label="Questions répondues"
        >
          <div
            className="h-full bg-primary transition-[width] duration-300"
            style={{
              width: `${questions.length ? (answeredCount / questions.length) * 100 : 0}%`,
            }}
          />
        </div>
      </div>

      {questions.map((question, index) => {
        const isMissing = missing.has(question.id);
        const selected = answers[question.id];
        const isTrueFalse = question.type === "vrai_faux";
        const isFree = question.type === "reponse_libre";
        return (
          <div
            key={question.id}
            ref={(el) => {
              questionRefs.current[question.id] = el;
            }}
            role={isTrueFalse ? "radiogroup" : isFree ? undefined : "group"}
            aria-labelledby={`q-${question.id}`}
            className={cn(
              "scroll-mt-24 border-b pb-6 transition-colors",
              isMissing && "border-destructive"
            )}
          >
            <p id={`q-${question.id}`} className="font-semibold">
              {index + 1}. {question.prompt}
            </p>
            {isFree ? (
              <p className="mt-1 text-xs text-muted-foreground">
                Réponse rédigée, corrigée par ton enseignant ·{" "}
                {formatPoints(question.points)} pt
                {question.points > 1 ? "s" : ""}
              </p>
            ) : (
              !isTrueFalse && (
                <p className="mt-1 text-xs text-muted-foreground">
                  Plusieurs réponses possibles.
                </p>
              )
            )}
            {isMissing && (
              <p className="mt-1 text-xs text-destructive">
                {isFree ? "Écris ta réponse." : "Choisis une réponse."}
              </p>
            )}
            {isFree ? (
              <Textarea
                aria-labelledby={`q-${question.id}`}
                value={texts[question.id] ?? ""}
                onChange={(e) => setText(question.id, e.target.value)}
                maxLength={10000}
                rows={5}
                className="mt-3"
              />
            ) : (
            <div
              className={cn(
                "mt-3 gap-2",
                isTrueFalse ? "grid grid-cols-2" : "flex flex-col"
              )}
            >
              {question.choix.map((choix) => {
                const checked = selected?.has(choix.id) ?? false;
                return (
                  <label
                    key={choix.id}
                    className={cn(
                      "flex min-h-11 cursor-pointer items-center gap-3 rounded-md border px-3 py-2 text-sm transition-colors hover:bg-muted has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
                      isTrueFalse && "justify-center font-medium",
                      checked && "border-primary bg-primary/5"
                    )}
                  >
                    {isTrueFalse ? (
                      <input
                        type="radio"
                        name={question.id}
                        checked={checked}
                        onChange={() => selectChoix(question.id, choix.id)}
                        className="sr-only"
                      />
                    ) : (
                      <Checkbox
                        checked={checked}
                        onCheckedChange={() =>
                          toggleChoix(question.id, choix.id)
                        }
                      />
                    )}
                    {choix.label}
                  </label>
                );
              })}
            </div>
            )}
          </div>
        );
      })}

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      <Button type="submit" loading={isPending} className="w-fit">
        {isPending ? "Correction…" : "Valider"}
      </Button>
    </form>
  );
}
