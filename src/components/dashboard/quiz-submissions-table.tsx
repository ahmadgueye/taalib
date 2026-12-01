"use client";

import { useState } from "react";
import Link from "next/link";

import { GrantAttemptButton } from "@/components/dashboard/grant-attempt-button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { attemptsLeft, isPassing } from "@/lib/quiz-attempts";
import { formatScore } from "@/lib/quiz-grading";
import { cn } from "@/lib/utils";

type Attempt = {
  id: string;
  score: number;
  totalPoints: number;
  status: "corrigee" | "a_corriger";
  completedAt: Date;
};

type StudentRow = {
  user: { id: string; fullName: string | null; email: string };
  attempts: Attempt[];
  bestScore: number;
  bestTotal: number;
  lastCompletedAt: Date;
  attemptsCount: number;
  correctedCount: number;
  pendingCount: number;
};

function ScoreBadge({
  score,
  total,
  passingScore,
}: {
  score: number;
  total: number;
  passingScore: number;
}) {
  const passed = isPassing(score, total, passingScore);
  return (
    <Badge
      className={cn(
        passed
          ? "bg-emerald-600 text-white dark:bg-emerald-500"
          : "bg-destructive text-white"
      )}
    >
      {formatScore(score, total)}
    </Badge>
  );
}

export function QuizSubmissionsTable({
  quizId,
  students,
  passingScore,
  maxAttempts,
  extras,
  notAttempted = [],
}: {
  quizId: string;
  students: StudentRow[];
  // Étudiants de la classe qui n'ont pas encore tenté le quiz.
  notAttempted?: { id: string; name: string }[];
  passingScore: number;
  // null : illimité.
  maxAttempts: number | null;
  // Tentatives accordées en plus, par id d'étudiant.
  extras: Record<string, number>;
}) {
  const [selected, setSelected] = useState<StudentRow | null>(null);

  function allowed(s: StudentRow) {
    return maxAttempts === null ? null : maxAttempts + (extras[s.user.id] ?? 0);
  }

  const selectedAllowed = selected ? allowed(selected) : null;
  const selectedLeft = selected
    ? attemptsLeft(
        maxAttempts,
        extras[selected.user.id] ?? 0,
        selected.attemptsCount
      )
    : null;

  return (
    <>
      <Table className="mt-4">
        <TableHeader>
          <TableRow>
            <TableHead>Étudiant</TableHead>
            <TableHead>Meilleur score</TableHead>
            <TableHead>Tentatives</TableHead>
            <TableHead>Dernière tentative</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {students.map((s) => (
            <TableRow
              key={s.user.id}
              className="cursor-pointer"
              onClick={() => setSelected(s)}
            >
              <TableCell>{s.user.fullName ?? s.user.email}</TableCell>
              <TableCell>
                <span className="inline-flex flex-wrap items-center gap-1.5">
                  {s.correctedCount > 0 && (
                    <ScoreBadge
                      score={s.bestScore}
                      total={s.bestTotal}
                      passingScore={passingScore}
                    />
                  )}
                  {s.pendingCount > 0 && (
                    <Badge variant="outline">À corriger</Badge>
                  )}
                </span>
              </TableCell>
              <TableCell className="text-muted-foreground">
                {s.attemptsCount}
                {allowed(s) !== null && ` / ${allowed(s)}`}
              </TableCell>
              <TableCell className="text-muted-foreground">
                {s.lastCompletedAt.toLocaleString("fr-FR", {
                  dateStyle: "medium",
                  timeStyle: "short",
                })}
              </TableCell>
            </TableRow>
          ))}
          {notAttempted.map((s) => (
            <TableRow key={s.id}>
              <TableCell>{s.name}</TableCell>
              <TableCell className="text-muted-foreground">Pas tenté</TableCell>
              <TableCell className="text-muted-foreground">
                0{maxAttempts !== null && ` / ${maxAttempts + (extras[s.id] ?? 0)}`}
              </TableCell>
              <TableCell className="text-muted-foreground">—</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      <Dialog open={selected !== null} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              Tentatives — {selected?.user.fullName ?? selected?.user.email}
            </DialogTitle>
          </DialogHeader>
          {selected && selectedAllowed !== null && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="text-muted-foreground">
                {selected.attemptsCount} sur {selectedAllowed} tentative
                {selectedAllowed > 1 ? "s" : ""}
                {selectedLeft === 0 ? " · plus de tentative" : ""}
              </span>
              <GrantAttemptButton quizId={quizId} userId={selected.user.id} />
            </div>
          )}
          <div className="flex flex-col gap-2">
            {selected?.attempts.map((a) => (
              <div
                key={a.id}
                className="flex items-center justify-between gap-2 border p-3 text-sm"
              >
                <span className="text-muted-foreground">
                  {a.completedAt.toLocaleString("fr-FR", {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                </span>
                {a.status === "a_corriger" ? (
                  <Link
                    href={`/dashboard/corrections/${a.id}`}
                    className="font-medium text-primary hover:underline"
                  >
                    Corriger la copie
                  </Link>
                ) : (
                  <ScoreBadge
                    score={a.score}
                    total={a.totalPoints}
                    passingScore={passingScore}
                  />
                )}
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
