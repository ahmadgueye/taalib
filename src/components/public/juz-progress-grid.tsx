import Link from "next/link";
import { CircleCheck } from "lucide-react";

import { MEMORIZATION_STYLES } from "@/lib/quran/memorization";
import {
  sectionPercent,
  type QuranProgress,
  type SectionProgress,
  type WordProgressBreakdown,
} from "@/lib/quran/sections";
import type { QuranChapter } from "@/lib/quran/types";
import { cn } from "@/lib/utils";

export function formatSectionPercent(progress: WordProgressBreakdown): string {
  const percent = sectionPercent(progress);
  if (percent > 0 && percent < 1) return "< 1 %";
  return `${Math.floor(percent)} %`;
}

// Barre empilée maîtrisé / en cours / à renforcer d'un hizb (ou d'un juz).
export function SectionBar({
  progress,
  label,
  className,
}: {
  progress: SectionProgress;
  label: string;
  className?: string;
}) {
  const share = (words: number) => `${(words / progress.total) * 100}%`;
  return (
    <div
      role="img"
      aria-label={`${label} : ${formatSectionPercent(progress)} maîtrisé`}
      title={`${label} : ${formatSectionPercent(progress)} maîtrisé`}
      className={cn("flex h-1.5 overflow-hidden rounded-full bg-muted", className)}
    >
      <div className={MEMORIZATION_STYLES.maitrise.solid} style={{ width: share(progress.maitrise) }} />
      <div className={MEMORIZATION_STYLES.en_cours.solid} style={{ width: share(progress.enCours) }} />
      <div className={MEMORIZATION_STYLES.a_renforcer.solid} style={{ width: share(progress.aRenforcer) }} />
    </div>
  );
}

function JuzCard({
  juz,
  hizb,
  chapter,
}: {
  juz: SectionProgress;
  hizb: [SectionProgress, SectionProgress];
  chapter: QuranChapter | undefined;
}) {
  const started = juz.total - juz.nonCommence > 0;
  return (
    <li>
      <Link
        href={`/coran?sourate=${juz.start[0]}&verset=${juz.start[1]}`}
        className={cn(
          "flex h-full flex-col gap-2 rounded-lg border p-3 transition-colors hover:bg-muted/50",
          juz.complete && "border-emerald-500/40 bg-emerald-500/5",
          !started && "text-muted-foreground"
        )}
      >
        <span className="flex items-center gap-1.5 text-sm font-medium">
          Juz {juz.number}
          {juz.complete ? (
            <CircleCheck
              aria-label="terminé"
              className="ml-auto size-4 text-emerald-600 dark:text-emerald-400"
            />
          ) : (
            <span className="ml-auto text-xs tabular-nums">
              {formatSectionPercent(juz)}
            </span>
          )}
        </span>
        <span className="truncate text-xs text-muted-foreground">
          {chapter?.nameSimple ?? `Sourate ${juz.start[0]}`}
          {juz.start[1] > 1 && ` ${juz.start[1]}`}
        </span>
        {/* Une seule barre pour le juz ; le trait d'un pixel marque la
            limite entre ses deux hizb. */}
        <span className="flex gap-px overflow-hidden rounded-full">
          {hizb.map((h) => (
            <SectionBar
              key={h.number}
              progress={h}
              label={`Hizb ${h.number}`}
              className="flex-1 rounded-none"
            />
          ))}
        </span>
      </Link>
    </li>
  );
}

// Les 30 juz, du juz 30 (Amma, par lequel la plupart commencent) au juz 1,
// chacun avec ses deux hizb. Encourage à finir un juz plutôt qu'à regarder
// un pourcentage global qui avance lentement.
export function JuzProgressGrid({
  progress,
  chapters,
}: {
  progress: QuranProgress;
  chapters: QuranChapter[];
}) {
  const chaptersById = new Map(chapters.map((c) => [c.id, c]));
  const completed = progress.juz.filter((j) => j.complete).length;
  const hizbCompleted = progress.hizb.filter((h) => h.complete).length;

  return (
    <section className="flex flex-col gap-3 rounded-xl border p-5">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="text-sm font-medium">Juz et hizb</h2>
        <p className="text-xs text-muted-foreground">
          {completed}/30 juz terminés · {hizbCompleted}/60 hizb terminés
        </p>
      </div>
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {[...progress.juz].reverse().map((juz) => (
          <JuzCard
            key={juz.number}
            juz={juz}
            hizb={[progress.hizb[juz.number * 2 - 2], progress.hizb[juz.number * 2 - 1]]}
            chapter={chaptersById.get(juz.start[0])}
          />
        ))}
      </ol>
    </section>
  );
}
