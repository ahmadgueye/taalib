"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown, MessageSquareText } from "lucide-react";

import { Card } from "@/components/ui/card";
import type { QuranChapter } from "@/lib/quran/types";
import {
  remarkVerseLabel,
  type RecitationRemark,
} from "@/lib/quran/recitation-remarks";
import { cn } from "@/lib/utils";

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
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

function RemarkGroups({
  remarks,
  chaptersById,
}: {
  remarks: RecitationRemark[];
  chaptersById: Map<number, QuranChapter>;
}) {
  return (
    <div className="space-y-5">
      {groupByChapter(remarks).map(([chapterId, list]) => {
        const chapter = chaptersById.get(chapterId);
        return (
          <section key={chapterId}>
            <h3 className="text-sm font-medium">
              {chapterId}. {chapter?.nameSimple ?? "Sourate"}
            </h3>
            <ul className="mt-2 divide-y rounded-lg ring-1 ring-foreground/10">
              {list.map((remark) => (
                <li key={remark.id} className="space-y-1 px-3 py-2.5">
                  <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                    <Link
                      href={`/coran?sourate=${chapterId}${remark.verseStart ? `&verset=${remark.verseStart}` : ""}`}
                      className="font-medium text-foreground hover:underline"
                    >
                      {remarkVerseLabel(remark)}
                    </Link>
                    <span>{formatDate(remark.createdAt)}</span>
                    {remark.resolvedAt && (
                      <span>· réglée le {formatDate(remark.resolvedAt)}</span>
                    )}
                  </p>
                  <p className="text-sm whitespace-pre-line">{remark.body}</p>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

// Les remarques laissées après les récitations, classées par sourate puis
// par verset : d'abord celles à travailler, les réglées repliées en bas.
export function RecitationRemarksPanel({
  remarks,
  chapters,
}: {
  remarks: RecitationRemark[];
  chapters: QuranChapter[];
}) {
  const [showResolved, setShowResolved] = useState(false);
  const chaptersById = new Map(chapters.map((c) => [c.id, c]));
  const open = remarks.filter((r) => r.resolvedAt === null);
  const resolved = remarks.filter((r) => r.resolvedAt !== null);

  return (
    <Card className="gap-4 p-5">
      <div className="flex items-center gap-2">
        <MessageSquareText className="size-4 text-muted-foreground" />
        <h2 className="font-heading text-lg font-semibold">
          Remarques de récitation
        </h2>
      </div>

      {remarks.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Les remarques sur tes récitations apparaîtront ici, classées par
          sourate et par verset.
        </p>
      ) : open.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Rien à retravailler pour le moment.
        </p>
      ) : (
        <RemarkGroups remarks={open} chaptersById={chaptersById} />
      )}

      {resolved.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setShowResolved((v) => !v)}
            aria-expanded={showResolved}
            className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
          >
            <ChevronDown
              className={cn("size-4 transition-transform", showResolved && "rotate-180")}
            />
            Remarques réglées ({resolved.length})
          </button>
          {showResolved && (
            <div className="mt-3 opacity-80">
              <RemarkGroups remarks={resolved} chaptersById={chaptersById} />
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
