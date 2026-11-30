import Link from "next/link";

import { readerHref } from "@/components/public/juz-progress-grid";
import type { QuranChapter } from "@/lib/quran/types";
import {
  remarkVerseLabel,
  type RecitationRemark,
} from "@/lib/quran/recitation-remarks";
import { cn } from "@/lib/utils";

function shortDate(iso: string) {
  const date = new Date(iso);
  return date.toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "short",
    ...(date.getFullYear() !== new Date().getFullYear() && { year: "numeric" }),
  });
}

function groupByChapter(remarks: RecitationRemark[]) {
  const groups = new Map<number, RecitationRemark[]>();
  for (const remark of remarks) {
    const list = groups.get(remark.chapterId);
    if (list) list.push(remark);
    else groups.set(remark.chapterId, [remark]);
  }
  return [...groups.entries()];
}

// Remarques de récitation regroupées par sourate : le nom de la sourate une
// seule fois, puis chaque remarque avec le passage visé en étiquette
// cliquable (vers le lecteur) et le texte de la remarque en avant. Partagé
// par le panneau élève de /memorisation et la fiche élève du dashboard
// (`readerQuery` y ouvre le mode marquage de l'élève).
export function RemarkGroups({
  remarks,
  chapters,
  readerQuery,
  resolved = false,
}: {
  remarks: RecitationRemark[];
  chapters: QuranChapter[];
  readerQuery?: string;
  resolved?: boolean;
}) {
  const chaptersById = new Map(chapters.map((c) => [c.id, c]));

  return (
    <div className="flex flex-col gap-4">
      {groupByChapter(remarks).map(([chapterId, list]) => (
        <section key={chapterId}>
          <h3 className="flex items-baseline gap-2 text-sm font-medium">
            <span className="tabular-nums text-muted-foreground">{chapterId}.</span>
            {chaptersById.get(chapterId)?.nameSimple ?? "Sourate"}
            {list.length > 1 && (
              <span className="text-xs font-normal text-muted-foreground tabular-nums">
                · {list.length}
              </span>
            )}
          </h3>
          <ul className="mt-2 flex flex-col gap-2">
            {list.map((remark) => (
              <li
                key={remark.id}
                className={cn(
                  "border-l-2 py-0.5 pl-3",
                  resolved ? "border-muted-foreground/30" : "border-rose-500/70"
                )}
              >
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <Link
                    href={readerHref(chapterId, remark.verseStart, readerQuery)}
                    className="rounded-md bg-muted px-1.5 py-0.5 text-xs font-medium transition-colors hover:bg-muted-foreground/20"
                  >
                    {remarkVerseLabel(remark)}
                  </Link>
                  <span className="ml-auto text-xs text-muted-foreground">
                    {resolved && remark.resolvedAt
                      ? `réglée le ${shortDate(remark.resolvedAt)}`
                      : shortDate(remark.createdAt)}
                  </span>
                </div>
                <p className="mt-1 text-sm whitespace-pre-line">{remark.body}</p>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
