import Link from "next/link";
import { MoveRight } from "lucide-react";

import { ProgressRing } from "@/components/public/progress-ring";
import {
  formatSectionPercent,
  SectionBar,
} from "@/components/public/juz-progress-grid";
import { Button } from "@/components/ui/button";
import type { MemorizationStatus } from "@/lib/db/schema";
import {
  computeQuranProgress,
  currentJuz,
  sectionPercent,
} from "@/lib/quran/sections";
import type { QuranChapter } from "@/lib/quran/types";

function plural(n: number, singular: string, pluralForm: string) {
  return `${n} ${n > 1 ? pluralForm : singular}`;
}

function formatPercent(percent: number) {
  return percent < 10 && percent > 0
    ? percent.toFixed(1).replace(".", ",")
    : String(Math.round(percent));
}

// Résumé de la mémorisation pour la page compte : le juz en cours en avant
// (un objectif proche motive plus que le pourcentage du Qur'an entier), puis
// le global. Même calcul que /memorisation (au prorata des mots de chaque
// verset), pour que les deux pages affichent les mêmes pourcentages.
export function QuranProgressCard({
  chapters,
  statusMap,
  lastVerse,
}: {
  chapters: QuranChapter[];
  statusMap: Record<string, MemorizationStatus>;
  // Dernier verset marqué, s'il y en a un.
  lastVerse: { verseKey: string; chapterId: number } | null;
}) {
  const progress = computeQuranProgress(statusMap);
  const breakdown = progress.global;
  const share = (words: number) =>
    breakdown.total > 0 ? (words / breakdown.total) * 100 : 0;
  const statuses = Object.values(statusMap);
  const maitrise = statuses.filter((s) => s === "maitrise").length;
  const enCours = statuses.filter((s) => s === "en_cours").length;
  const aRenforcer = statuses.filter((s) => s === "a_renforcer").length;
  const started = statuses.length > 0;
  const lastChapter = chapters.find((c) => c.id === lastVerse?.chapterId);
  const juz = progress.juz[currentJuz(lastVerse?.verseKey ?? null) - 1];
  const hizb = [progress.hizb[juz.number * 2 - 2], progress.hizb[juz.number * 2 - 1]];
  const percent = sectionPercent(juz);

  // Couleurs de clartés différentes, pas seulement de teintes.
  const legend = [
    { label: "Maîtrisés", count: maitrise, words: breakdown.maitrise, color: "bg-foreground" },
    { label: "En cours", count: enCours, words: breakdown.enCours, color: "bg-chart-1" },
    { label: "À renforcer", count: aRenforcer, words: breakdown.aRenforcer, color: "bg-chart-2" },
  ];

  return (
    <div className="flex flex-col gap-4 bg-card p-5">
      <div className="flex items-center gap-4">
        <div className="relative flex size-16 shrink-0 items-center justify-center">
          <ProgressRing value={percent} size={64} strokeWidth={6} />
          <span className="absolute text-xs font-bold tabular-nums">
            {formatPercent(percent)} %
          </span>
        </div>
        <div className="min-w-0">
          <p className="font-semibold">
            {started
              ? juz.complete
                ? `Juz ${juz.number} terminé`
                : `Juz ${juz.number} en cours`
              : "Pas encore de verset suivi"}
          </p>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {started
              ? lastChapter
                ? `Dernière sourate : ${lastChapter.nameSimple}`
                : "au prorata des mots"
              : "Ta progression apparaîtra ici après ta première récitation."}
          </p>
        </div>
      </div>

      {started && (
        <>
          <ul className="flex flex-col gap-2 text-sm">
            {hizb.map((h) => (
              <li key={h.number} className="flex items-center gap-3">
                <span className="w-16 shrink-0 text-muted-foreground">
                  Hizb {h.number}
                </span>
                <SectionBar progress={h} label={`Hizb ${h.number}`} className="flex-1" />
                <span className="w-12 shrink-0 text-right font-semibold tabular-nums">
                  {formatSectionPercent(h)}
                </span>
              </li>
            ))}
          </ul>
          <p className="flex items-baseline justify-between border-t pt-3 text-sm">
            <span className="text-muted-foreground">Qur&apos;an entier</span>
            <span className="font-semibold tabular-nums">
              {formatPercent(share(breakdown.maitrise))} %
            </span>
          </p>
          <div aria-hidden className="flex h-2.5 bg-foreground/10">
            {legend.map((item) => (
              <div
                key={item.label}
                className={item.color}
                style={{ width: `${share(item.words)}%` }}
              />
            ))}
          </div>
          <ul className="flex flex-col gap-1.5 text-sm">
            {legend.map((item) => (
              <li key={item.label} className="flex items-center gap-2">
                <span aria-hidden className={`size-2.5 ${item.color}`} />
                <span className="flex-1">{item.label}</span>
                <span className="font-semibold tabular-nums">
                  {plural(item.count, "verset", "versets")}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      <Button
        render={<Link href={started ? "/memorisation" : "/coran"} />}
        nativeButton={false}
      >
        {started ? "Voir ma mémorisation" : "Ouvrir le Qur'an"}
        <MoveRight />
      </Button>
    </div>
  );
}
