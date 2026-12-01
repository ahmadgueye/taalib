import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getCurrentProfile } from "@/lib/auth/get-session";
import { getPendingCopies } from "@/lib/db/queries/corrections";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Corrections" };

type Props = {
  searchParams: Promise<{ classe?: string }>;
};

// File de correction : les copies avec des réponses libres qui attendent une
// note, les plus anciennes d'abord. Filtrable par classe (`?classe=`).
export default async function CorrectionsPage({ searchParams }: Props) {
  const profile = await getCurrentProfile();
  if (profile?.role !== "admin") notFound();

  const { classe } = await searchParams;
  const copies = await getPendingCopies();
  const classOptions = [
    ...new Map(
      copies.flatMap((c) => c.classes).map((c) => [c.id, c.name])
    ),
  ].sort((a, b) => a[1].localeCompare(b[1], "fr"));
  const visible = classe
    ? copies.filter((c) => c.classes.some((k) => k.id === classe))
    : copies;

  return (
    <div>
      <h1 className="font-heading text-2xl font-semibold tracking-tight">
        Corrections
      </h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Les copies avec des réponses rédigées, en attente de ta note. Les
        évaluations orales se notent depuis le suivi de chaque classe.
      </p>

      {classOptions.length > 1 && (
        <nav className="mt-4 flex flex-wrap gap-2" aria-label="Filtrer par classe">
          {[["", "Toutes"] as const, ...classOptions].map(([id, name]) => {
            const active = (classe ?? "") === id;
            return (
              <Link
                key={id || "all"}
                href={id ? `/dashboard/corrections?classe=${id}` : "/dashboard/corrections"}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "border px-3 py-1 text-sm transition-colors hover:bg-muted",
                  active && "border-primary bg-primary/5 font-medium"
                )}
              >
                {name}
              </Link>
            );
          })}
        </nav>
      )}

      {visible.length === 0 ? (
        <p className="mt-8 text-sm text-muted-foreground">
          Aucune copie à corriger.
        </p>
      ) : (
        <Table className="mt-6">
          <TableHeader>
            <TableRow>
              <TableHead>Étudiant</TableHead>
              <TableHead>Quiz</TableHead>
              <TableHead>Envoyée le</TableHead>
              <TableHead className="text-right">Action</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.map((c) => (
              <TableRow key={c.id}>
                <TableCell>
                  <span className="font-medium">
                    {c.studentName ?? c.studentEmail}
                  </span>
                  <span className="mt-1 flex flex-wrap gap-1">
                    {c.classes.map((k) => (
                      <Badge key={k.id} variant="outline">
                        {k.name}
                      </Badge>
                    ))}
                  </span>
                </TableCell>
                <TableCell>
                  {c.quizTitle}
                  <span className="block text-xs text-muted-foreground">
                    {c.thematiqueTitle}
                  </span>
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {c.completedAt.toLocaleString("fr-FR", {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                </TableCell>
                <TableCell className="text-right">
                  <Button
                    size="sm"
                    render={<Link href={`/dashboard/corrections/${c.id}`} />}
                    nativeButton={false}
                  >
                    Corriger
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
