import Link from "next/link";

import { JuzProgressGrid } from "@/components/public/juz-progress-grid";
import type { MemorizationStatus } from "@/lib/db/schema";
import {
  computeChapterMemorizationSummaries,
  findApproachingMastery,
  findNeedingReinforcement,
  findRecentActivity,
  MEMORIZATION_STYLES,
  type ChapterListEntry,
} from "@/lib/quran/memorization";
import {
  computeQuranProgress,
  sectionPercent,
  type QuranProgress,
} from "@/lib/quran/sections";
import type { QuranChapter } from "@/lib/quran/types";
import { cn } from "@/lib/utils";

const LIST_SIZE = 3;

function formatPercent(percent: number): string {
  return `${percent.toLocaleString("fr-FR", {
    maximumFractionDigits: percent < 10 ? 2 : 1,
  })} %`;
}

function formatRelativeDate(iso: string): string {
  const diffDays = Math.round(
    (new Date(iso).getTime() - Date.now()) / 86_400_000,
  );
  return new Intl.RelativeTimeFormat("fr", { numeric: "auto" }).format(
    diffDays,
    "day",
  );
}

function plural(n: number, singular: string, pluralForm: string) {
  return `${n} ${n > 1 ? pluralForm : singular}`;
}

// Pourcentage du Qur'an maîtrisé et une seule barre par statut (au prorata
// des mots) : une barre droite garde les proportions, là où un anneau avec
// des bouts arrondis gonflait les toutes petites parts.
export function MemorizationOverview({
  chapters,
  statusMap,
  progress,
}: {
  chapters: QuranChapter[];
  statusMap: Record<string, MemorizationStatus>;
  progress: QuranProgress;
}) {
  const { global } = progress;
  const statuses = Object.values(statusMap);
  const count = (status: MemorizationStatus) =>
    statuses.filter((s) => s === status).length;
  const masteredChapters = computeChapterMemorizationSummaries(
    chapters,
    statusMap,
  ).filter((s) => s.maitrise === s.chapter.versesCount).length;

  const segments = [
    {
      key: "maitrise",
      words: global.maitrise,
      label: plural(count("maitrise"), "verset maîtrisé", "versets maîtrisés"),
      solid: MEMORIZATION_STYLES.maitrise.solid,
    },
    {
      key: "en_cours",
      words: global.enCours,
      label: `${count("en_cours")} en cours`,
      solid: MEMORIZATION_STYLES.en_cours.solid,
    },
    {
      key: "a_renforcer",
      words: global.aRenforcer,
      label: `${count("a_renforcer")} à renforcer`,
      solid: MEMORIZATION_STYLES.a_renforcer.solid,
    },
  ];

  return (
    <section className="flex flex-col gap-3 rounded-xl border p-5">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <p className="font-heading text-3xl font-semibold tabular-nums">
          {formatPercent(sectionPercent(global))}
        </p>
        <p className="text-sm text-muted-foreground">du Qur&apos;an maîtrisé</p>
      </div>
      <div
        role="img"
        aria-label={`Répartition : ${segments.map((s) => s.label).join(", ")}`}
        className="flex h-2.5 overflow-hidden rounded-full bg-muted"
      >
        {segments.map((segment) =>
          segment.words > 0 ? (
            <div
              key={segment.key}
              className={cn("min-w-0.5", segment.solid)}
              style={{ width: `${(segment.words / global.total) * 100}%` }}
            />
          ) : null,
        )}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {segments.map((segment) => (
          <li key={segment.key} className="flex items-center gap-1.5">
            <span aria-hidden className={cn("size-2 rounded-full", segment.solid)} />
            {segment.label}
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">
        {masteredChapters}/{chapters.length} sourates terminées · calculé au
        prorata des mots de chaque verset
      </p>
    </section>
  );
}

function ChapterList({
  title,
  entries,
  emptyLabel,
  renderMeta,
}: {
  title: string;
  entries: { chapter: QuranChapter }[];
  emptyLabel: string;
  renderMeta: (index: number) => string;
}) {
  return (
    <div className="rounded-xl border p-4">
      <h3 className="text-sm font-medium">{title}</h3>
      {entries.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">{emptyLabel}</p>
      ) : (
        <ul className="mt-1 -mx-2">
          {entries.map((entry, index) => (
            <li key={entry.chapter.id}>
              <Link
                href={`/coran?sourate=${entry.chapter.id}`}
                className="flex items-center gap-2 rounded-md px-2 py-2 text-sm hover:bg-muted/50"
              >
                <span className="tabular-nums text-muted-foreground">
                  {entry.chapter.id}.
                </span>
                <span className="truncate">{entry.chapter.nameSimple}</span>
                <span className="ml-auto shrink-0 tabular-nums text-xs text-muted-foreground">
                  {renderMeta(index)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// Les sourates sur lesquelles revenir : à renforcer, presque terminées,
// travaillées récemment.
export function MemorizationShortlists({
  chapters,
  statusMap,
  recentActivity,
}: {
  chapters: QuranChapter[];
  statusMap: Record<string, MemorizationStatus>;
  recentActivity: Record<number, string>;
}) {
  const summaries = computeChapterMemorizationSummaries(chapters, statusMap);
  const reinforce: ChapterListEntry[] = findNeedingReinforcement(summaries, LIST_SIZE);
  const approaching = findApproachingMastery(summaries, LIST_SIZE);
  const recent = findRecentActivity(chapters, recentActivity, LIST_SIZE);

  return (
    <div className="grid gap-3 md:grid-cols-3">
      <ChapterList
        title="À renforcer"
        entries={reinforce}
        emptyLabel="Rien à renforcer pour l'instant."
        renderMeta={(i) =>
          plural(reinforce[i].aRenforcer, "verset", "versets")
        }
      />
      <ChapterList
        title="Proches de la maîtrise"
        entries={approaching}
        emptyLabel="Rien pour l'instant."
        renderMeta={(i) => `${Math.floor(approaching[i].progress * 100)} %`}
      />
      <ChapterList
        title="Reprise récente"
        entries={recent}
        emptyLabel="Aucune activité récente."
        renderMeta={(i) => formatRelativeDate(recent[i].updatedAt)}
      />
    </div>
  );
}

// Vue d'ensemble complète, utilisée telle quelle sur la fiche élève du
// dashboard ; /memorisation assemble les mêmes blocs dans son propre ordre.
export function MemorizationDashboard({
  chapters,
  statusMap,
  recentActivity,
}: {
  chapters: QuranChapter[];
  statusMap: Record<string, MemorizationStatus>;
  recentActivity: Record<number, string>;
}) {
  const progress = computeQuranProgress(statusMap);
  return (
    <div className="flex flex-col gap-4">
      <MemorizationOverview
        chapters={chapters}
        statusMap={statusMap}
        progress={progress}
      />
      <MemorizationShortlists
        chapters={chapters}
        statusMap={statusMap}
        recentActivity={recentActivity}
      />
      <JuzProgressGrid progress={progress} chapters={chapters} />
    </div>
  );
}
