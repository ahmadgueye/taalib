import Link from "next/link";
import { notFound } from "next/navigation";
import {
  Award,
  Check,
  ChevronRight,
  ClipboardCheck,
  TriangleAlert,
} from "lucide-react";

import { Breadcrumbs } from "@/components/dashboard/breadcrumbs";
import { GrantAttemptButton } from "@/components/dashboard/grant-attempt-button";
import { StudentMemorizationColumn } from "@/components/dashboard/student-memorization-column";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentProfile } from "@/lib/auth/get-session";
import { INACTIVE_AFTER_DAYS, isInactive } from "@/lib/class-progress";
import {
  getClassProgress,
  getRessourceCompletionDates,
} from "@/lib/db/queries/class-progress";
import { getClassById, getClassCoursOutline } from "@/lib/db/queries/classes";
import { getStudentContact } from "@/lib/db/queries/users";
import { formatPhone } from "@/lib/phone";
import {
  getLastMarkedVerse,
  getMemorizationStatus,
  getRecentChapterActivity,
} from "@/lib/db/queries/quran-memorization";
import {
  getExtraAttemptsForUser,
  getQuizScores,
} from "@/lib/db/queries/quiz-tentatives";
import { certificatePath } from "@/lib/certificates";
import { getCertificatesForUser } from "@/lib/db/queries/certificates";
import { getPendingCopiesForUser } from "@/lib/db/queries/corrections";
import { attemptsLeft, isPassing } from "@/lib/quiz-attempts";
import {
  formatScore,
  isTeacherGraded,
  formatLabel,
} from "@/lib/quiz-grading";
import { getRemarksForUser } from "@/lib/db/queries/recitation-remarks";
import { computeQuranProgress } from "@/lib/quran/sections";
import { getChapters } from "@/lib/quran/queries";
import { cn } from "@/lib/utils";

type Props = {
  params: Promise<{ id: string; userId: string }>;
};

const dateFormat = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium" });

function ageOn(birthDate: string, now: Date) {
  const [y, m, d] = birthDate.split("-").map(Number);
  const beforeBirthday =
    now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d);
  return now.getFullYear() - y - (beforeBirthday ? 1 : 0);
}

function plural(n: number, singular: string, pluralForm: string) {
  return `${n} ${n > 1 ? pluralForm : singular}`;
}

function formatPercent(value: number) {
  return value.toLocaleString("fr-FR", {
    maximumFractionDigits: value > 0 && value < 10 ? 1 : 0,
  });
}

export default async function ClassStudentPage({ params }: Props) {
  const profile = await getCurrentProfile();
  if (profile?.role !== "admin") notFound();

  const { id, userId } = await params;
  const [classe, progress, outline, contact] = await Promise.all([
    getClassById(id),
    getClassProgress(id),
    getClassCoursOutline(id),
    getStudentContact(userId),
  ]);
  const student = progress.find((s) => s.userId === userId);
  if (!classe || !student) notFound();

  // Ce que l'étudiant voit de la classe : les éléments débloqués, et pour un
  // ancien élève, seulement ceux débloqués avant son départ.
  const visible = (unlockedAt: Date | null): unlockedAt is Date =>
    unlockedAt !== null && (student.leftAt === null || unlockedAt <= student.leftAt);
  const cours = outline
    .map((c) => ({
      ...c,
      thematiques: c.thematiques
        .map((t) => ({
          ...t,
          ressources: t.ressources.filter((r) => visible(r.unlockedAt)),
          quiz: t.quiz.filter((q) => visible(q.unlockedAt)),
        }))
        .filter((t) => t.ressources.length + t.quiz.length > 0),
    }))
    .filter((c) => c.thematiques.length > 0);

  const ressourceIds = cours.flatMap((c) =>
    c.thematiques.flatMap((t) => t.ressources.map((r) => r.id))
  );
  const quizIds = cours.flatMap((c) =>
    c.thematiques.flatMap((t) => t.quiz.map((q) => q.id))
  );
  const [
    completions,
    scores,
    extras,
    chapters,
    statusMap,
    recentActivity,
    remarks,
    lastVerse,
    pendingCopies,
    certificateList,
  ] = await Promise.all([
    getRessourceCompletionDates(userId, ressourceIds),
    getQuizScores(userId, quizIds),
    getExtraAttemptsForUser(userId, quizIds),
    getChapters(),
    getMemorizationStatus(userId),
    getRecentChapterActivity(userId),
    getRemarksForUser(userId),
    getLastMarkedVerse(userId),
    getPendingCopiesForUser(userId),
    getCertificatesForUser(userId),
  ]);

  const now = new Date();
  const inactive = isInactive(student.lastActivityAt, now);
  const quranProgress = computeQuranProgress(statusMap);
  const toReinforce = Object.values(statusMap).filter(
    (s) => s === "a_renforcer"
  ).length;

  // État de chaque quiz, calculé une fois : sert au résumé des cours, au
  // détail et au bloc « À traiter ».
  const quizState = new Map(
    cours.flatMap((c) =>
      c.thematiques.flatMap((t) =>
        t.quiz.map((q) => {
          const score = scores.get(q.id);
          // Seules les tentatives corrigées ont une note.
          const graded = !!score && score.correctedCount > 0;
          const passed =
            graded && isPassing(score.bestScore, score.bestTotal, q.passingScore);
          const pending = (score?.pendingCount ?? 0) > 0;
          const teacher = isTeacherGraded(q.format);
          const used = score?.attemptsCount ?? 0;
          const left = attemptsLeft(q.maxAttempts, extras.get(q.id) ?? 0, used);
          const blocked =
            !teacher && score !== undefined && !passed && !pending && left === 0;
          return [
            q.id,
            { score, graded, passed, pending, teacher, used, left, blocked },
          ] as const;
        })
      )
    )
  );

  const courseSummaries = cours.map((c) => {
    const ressources = c.thematiques.flatMap((t) => t.ressources);
    const quiz = c.thematiques.flatMap((t) => t.quiz);
    return {
      id: c.id,
      read: ressources.filter((r) => completions.has(r.id)).length,
      lessons: ressources.length,
      passed: quiz.filter((q) => quizState.get(q.id)?.passed).length,
      quiz: quiz.length,
      // Un quiz raté (ou bloqué) met le compteur de quiz du cours en rouge.
      needsAttention: quiz.some((q) => {
        const state = quizState.get(q.id);
        return state?.graded && !state.passed;
      }),
    };
  });

  const blockedQuiz = cours.flatMap((c) =>
    c.thematiques.flatMap((t) =>
      t.quiz
        .filter((q) => quizState.get(q.id)?.blocked)
        .map((q) => ({ ...q, coursTitle: c.title }))
    )
  );
  const openRemarks = remarks.filter((r) => r.resolvedAt === null).length;
  const quizTitles = new Map(
    cours.flatMap((c) => c.thematiques.flatMap((t) => t.quiz.map((q) => [q.id, q.title])))
  );
  // Évaluations orales ouvertes à l'élève et pas encore réussis : à noter.
  const oralsToGrade = cours.flatMap((c) =>
    c.thematiques.flatMap((t) =>
      t.quiz
        .filter((q) => {
          const state = quizState.get(q.id);
          return state?.teacher && !state.passed;
        })
        .map((q) => ({ ...q, coursTitle: c.title }))
    )
  );

  const stats = [
    {
      label: "Leçons lues",
      value: student.lessons.total > 0
        ? `${student.lessons.read}/${student.lessons.total}`
        : "—",
    },
    {
      label: "Quiz réussis",
      value: student.quiz.total > 0
        ? `${student.quiz.passed}/${student.quiz.total}`
        : "—",
      hint:
        student.quiz.averageScore !== null
          ? `moyenne ${Math.round(student.quiz.averageScore)} %`
          : undefined,
    },
    {
      label: "Qur'an mémorisé",
      value: `${formatPercent(student.quran.percent)} %`,
    },
    {
      label: "Dernière activité",
      value: student.lastActivityAt
        ? dateFormat.format(student.lastActivityAt)
        : "Jamais",
      warning: inactive,
    },
  ];

  const hasAlerts =
    blockedQuiz.length > 0 ||
    pendingCopies.length > 0 ||
    oralsToGrade.length > 0 ||
    toReinforce > 0 ||
    openRemarks > 0 ||
    inactive;

  return (
    <div>
      <Breadcrumbs
        items={[
          { label: "Classes", href: "/dashboard/classes" },
          { label: classe.name, href: `/dashboard/classes/${classe.id}` },
          { label: student.name },
        ]}
      />

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-heading text-2xl font-semibold tracking-tight">
            {student.name}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {student.email}
            {student.leftAt &&
              ` · ancien élève depuis le ${dateFormat.format(student.leftAt)}`}
          </p>
        </div>
        <Button
          size="sm"
          className="gap-1.5"
          render={<Link href={`/coran?eleve=${userId}`} />}
          nativeButton={false}
        >
          <ClipboardCheck />
          Marquer une récitation
        </Button>
      </div>
      {contact && (contact.phone || contact.address || contact.birthDate) && (
        <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
          {contact.phone && (
            <div className="flex gap-1.5">
              <dt className="text-muted-foreground">Téléphone</dt>
              <dd>
                <a href={`tel:${contact.phone.replace(/[^\d+]/g, "")}`} className="underline-offset-4 hover:underline">
                  {formatPhone(contact.phone)}
                </a>
              </dd>
            </div>
          )}
          {contact.birthDate && (
            <div className="flex gap-1.5">
              <dt className="text-muted-foreground">Né(e) le</dt>
              <dd>
                {dateFormat.format(new Date(`${contact.birthDate}T00:00:00`))} ({ageOn(contact.birthDate, now)} ans)
              </dd>
            </div>
          )}
          {contact.address && (
            <div className="flex gap-1.5">
              <dt className="text-muted-foreground">Adresse</dt>
              <dd className="whitespace-pre-line">{contact.address}</dd>
            </div>
          )}
        </dl>
      )}

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((s) => (
          <Card key={s.label}>
            <CardHeader>
              <CardDescription>{s.label}</CardDescription>
              <CardTitle
                className={cn(
                  "flex items-baseline gap-2 font-heading text-2xl",
                  s.warning && "text-amber-600"
                )}
              >
                {s.value}
                {s.hint && (
                  <span className="font-sans text-xs font-normal text-muted-foreground">
                    {s.hint}
                  </span>
                )}
                {s.warning && (
                  <TriangleAlert
                    className="size-5 self-center"
                    aria-label={`Aucune activité depuis plus de ${INACTIVE_AFTER_DAYS} jours`}
                  />
                )}
              </CardTitle>
            </CardHeader>
          </Card>
        ))}
      </div>

      {/* Ce qui demande une action, réuni en un seul endroit ; rien
          n'apparaît quand tout va bien. */}
      {hasAlerts && (
        <section className="mt-6 rounded-xl border border-amber-500/40 bg-amber-500/5 p-4">
          <h2 className="flex items-center gap-2 text-sm font-medium">
            <TriangleAlert className="size-4 text-amber-600" />
            À traiter
          </h2>
          <ul className="mt-2 flex flex-col gap-2 text-sm">
            {pendingCopies.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <span>
                  Copie « {quizTitles.get(c.quizId) ?? "Quiz"} » à corriger
                  <span className="text-muted-foreground">
                    {" "}
                    · envoyée le {dateFormat.format(c.completedAt)}
                  </span>
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  render={<Link href={`/dashboard/corrections/${c.id}`} />}
                  nativeButton={false}
                >
                  Corriger
                </Button>
              </li>
            ))}
            {oralsToGrade.map((q) => (
              <li key={q.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <span>
                  {formatLabel(q.format)} « {q.title} » à noter
                  <span className="text-muted-foreground"> · {q.coursTitle}</span>
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  render={
                    <Link
                      href={`/dashboard/classes/${classe.id}/quiz/${q.id}/oral/${userId}`}
                    />
                  }
                  nativeButton={false}
                >
                  Noter
                </Button>
              </li>
            ))}
            {blockedQuiz.map((q) => (
              <li key={q.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <span>
                  Quiz « {q.title} » bloqué : plus de tentative
                  <span className="text-muted-foreground"> · {q.coursTitle}</span>
                </span>
                <GrantAttemptButton quizId={q.id} userId={userId} />
              </li>
            ))}
            {inactive && (
              <li>
                {student.lastActivityAt
                  ? `Aucune activité depuis plus de ${INACTIVE_AFTER_DAYS} jours.`
                  : "Aucune activité pour l'instant."}
              </li>
            )}
            {(toReinforce > 0 || openRemarks > 0) && (
              <li>
                {[
                  toReinforce > 0 &&
                    plural(toReinforce, "verset à renforcer", "versets à renforcer"),
                  openRemarks > 0 &&
                    plural(openRemarks, "remarque ouverte", "remarques ouvertes"),
                ]
                  .filter(Boolean)
                  .join(" · ")}{" "}
                en mémorisation.
              </li>
            )}
          </ul>
        </section>
      )}

      <section className="mt-8" aria-labelledby="certificats">
        <h2
          id="certificats"
          className="flex items-center gap-2 font-heading text-lg font-semibold tracking-tight"
        >
          <Award className="size-5 text-muted-foreground" />
          Certificats
        </h2>
        {certificateList.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">
            Aucun certificat pour l&apos;instant : il est délivré quand toutes
            les évaluations d&apos;une thématique sont validées.
          </p>
        ) : (
          <ul className="mt-3 divide-y rounded-xl border text-sm">
            {certificateList.map((c) => (
              <li
                key={c.code}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3"
              >
                <span className="min-w-0">
                  <span className="font-medium">{c.thematiqueTitle}</span>
                  <span className="text-muted-foreground">
                    {" "}
                    · {c.coursTitle} · délivré le {dateFormat.format(c.issuedAt)}
                  </span>
                </span>
                <Link
                  href={certificatePath(c.code)}
                  target="_blank"
                  className="shrink-0 font-medium text-primary hover:underline"
                >
                  {c.code}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="mt-8 grid items-start gap-x-8 gap-y-10 lg:grid-cols-2">
        <section className="min-w-0">
          <h2 className="font-heading text-lg font-semibold tracking-tight">
            Cours
          </h2>
          {cours.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">
              Rien n&apos;est encore débloqué pour cet étudiant.
            </p>
          ) : (
            <div className="mt-4 flex flex-col gap-2">
              {cours.map((c, index) => {
                const summary = courseSummaries[index];
                const done =
                  summary.read === summary.lessons &&
                  summary.passed === summary.quiz;
                return (
                  <details
                    key={c.id}
                    open
                    className="group rounded-xl border"
                  >
                    <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 hover:bg-muted/50 [&::-webkit-details-marker]:hidden">
                      <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90" />
                      <span className="min-w-0 flex-1 truncate font-medium">
                        {c.title}
                      </span>
                      <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground tabular-nums">
                        {summary.lessons > 0 && (
                          <span>
                            {summary.read}/{summary.lessons} leçon
                            {summary.lessons > 1 ? "s" : ""}
                          </span>
                        )}
                        {summary.quiz > 0 && (
                          <span className={cn(summary.needsAttention && "text-rose-600")}>
                            {summary.passed}/{summary.quiz} quiz
                          </span>
                        )}
                        {done && (
                          <Check
                            aria-label="terminé"
                            className="size-4 text-emerald-600"
                          />
                        )}
                      </span>
                    </summary>
                    {c.thematiques.map((t) => (
                      <div key={t.id} className="border-t px-4 py-3">
                        <p className="text-sm font-medium">{t.title}</p>
                        <ul className="mt-2 flex flex-col gap-1.5 text-sm">
                          {t.ressources.map((r) => {
                            const readAt = completions.get(r.id);
                            return (
                              <li key={r.id} className="flex items-center justify-between gap-3">
                                <span className={cn(!readAt && "text-muted-foreground")}>
                                  {r.title}
                                </span>
                                {readAt ? (
                                  <span className="flex shrink-0 items-center gap-1 text-xs text-emerald-600">
                                    <Check className="size-3.5" />
                                    lue le {dateFormat.format(readAt)}
                                  </span>
                                ) : (
                                  <span className="shrink-0 text-xs text-muted-foreground">
                                    à lire
                                  </span>
                                )}
                              </li>
                            );
                          })}
                          {t.quiz.map((q) => {
                            const state = quizState.get(q.id)!;
                            const { score, passed, used, left } = state;
                            return (
                              <li key={q.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                                <span className={cn(!score && "text-muted-foreground")}>
                                  {state.teacher
                                    ? formatLabel(q.format)
                                    : "Quiz"}{" "}
                                  · {q.title}
                                </span>
                                {state.teacher && !passed ? (
                                  <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                                    {state.graded && score && (
                                      <Badge className="bg-destructive text-white">
                                        {formatScore(score.bestScore, score.bestTotal)}
                                      </Badge>
                                    )}
                                    <Link
                                      href={`/dashboard/classes/${classe.id}/quiz/${q.id}/oral/${userId}`}
                                      className="font-medium text-primary hover:underline"
                                    >
                                      {state.graded ? "Nouvelle session" : "Noter"}
                                    </Link>
                                  </span>
                                ) : score ? (
                                  <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                                    {state.blocked && (
                                      <GrantAttemptButton quizId={q.id} userId={userId} />
                                    )}
                                    <span className={cn(state.blocked && "text-rose-600")}>
                                      {score.attemptsCount}
                                      {left !== null && `/${used + left}`}{" "}
                                      {state.teacher ? "session" : "tentative"}
                                      {score.attemptsCount > 1 ? "s" : ""}
                                    </span>
                                    {state.pending && (
                                      <Badge variant="outline">À corriger</Badge>
                                    )}
                                    {state.graded && (
                                      <Badge
                                        className={cn(
                                          passed
                                            ? "bg-emerald-600 text-white dark:bg-emerald-500"
                                            : "bg-destructive text-white"
                                        )}
                                      >
                                        {formatScore(score.bestScore, score.bestTotal)}
                                      </Badge>
                                    )}
                                  </span>
                                ) : (
                                  <span className="shrink-0 text-xs text-muted-foreground">
                                    pas tenté
                                  </span>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    ))}
                  </details>
                );
              })}
            </div>
          )}
        </section>

        <section className="min-w-0">
          <h2 className="font-heading text-lg font-semibold tracking-tight">
            Mémorisation du Qur&apos;an
          </h2>
          <div className="mt-4">
            <StudentMemorizationColumn
              userId={userId}
              chapters={chapters}
              statusMap={statusMap}
              progress={quranProgress}
              recentActivity={recentActivity}
              remarks={remarks}
              lastVerseKey={lastVerse?.verseKey ?? null}
            />
          </div>
        </section>
      </div>
    </div>
  );
}
