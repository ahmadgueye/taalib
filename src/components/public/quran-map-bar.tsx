import Link from "next/link";

import {
  formatSectionPercent,
  readerHref,
} from "@/components/public/juz-progress-grid";
import type { MemorizationStatus } from "@/lib/db/schema";
import { MEMORIZATION_STYLES } from "@/lib/quran/memorization";
import {
  CHAPTER_MAP_SECTIONS,
  clipToRange,
  computeQuranMapRuns,
  JUZ_MAP_SECTIONS,
  mapPercent,
  type QuranMapRun,
} from "@/lib/quran/quran-map";
import { QURAN_WORD_COUNT, type QuranProgress } from "@/lib/quran/sections";
import type { QuranChapter } from "@/lib/quran/types";
import { cn } from "@/lib/utils";

const DRAW_ORDER: Record<MemorizationStatus, number> = {
  maitrise: 0,
  en_cours: 1,
  a_renforcer: 2,
};

type MapSegment = {
  key: number;
  start: number;
  words: number;
  href: string;
  title: string;
  // Texte sous la barre ; `keyLabel` le garde visible sur téléphone.
  label?: string;
  keyLabel?: boolean;
};

// Une barre lue de droite à gauche comme le mushaf, sur la plage
// [rangeStart, rangeStart + rangeWords) mesurée en mots depuis 1:1. Les
// versets y sont colorés selon leur statut ; les segments (juz ou
// sourates) sont séparés par un trait fin et ouvrent le lecteur.
function MapBar({
  runs,
  rangeStart,
  rangeWords,
  segments,
  markers = [],
  edges,
}: {
  runs: QuranMapRun[];
  rangeStart: number;
  rangeWords: number;
  segments: MapSegment[];
  markers?: { at: number; label: string }[];
  edges: [left: string, middle: string, right: string];
}) {
  const right = (at: number) => `${mapPercent(at - rangeStart, rangeWords)}%`;
  const width = (words: number) => `${mapPercent(words, rangeWords)}%`;
  // Une plage d'un verset fait au moins 2 px : deux plages voisines peuvent
  // se chevaucher, alors « à renforcer » est dessiné en dernier pour rester
  // visible.
  const sorted = [...runs].sort(
    (a, b) => DRAW_ORDER[a.status] - DRAW_ORDER[b.status]
  );

  return (
    <div className="flex flex-col gap-1">
      <div className="relative h-5 overflow-hidden rounded-md bg-muted">
        {sorted.map((run) => (
          <div
            key={`${run.status}-${run.start}`}
            className={cn(
              "absolute inset-y-0 min-w-0.5",
              MEMORIZATION_STYLES[run.status].solid
            )}
            style={{ right: right(run.start), width: width(run.words) }}
          />
        ))}
        {segments.map((segment) => (
          <Link
            key={segment.key}
            href={segment.href}
            title={segment.title}
            aria-label={segment.title}
            className="absolute inset-y-0 border-l border-background/70 transition-colors first:border-l-0 hover:bg-foreground/15"
            style={{ right: right(segment.start), width: width(segment.words) }}
          />
        ))}
        {markers.map((marker) => (
          <div
            key={marker.at}
            title={marker.label}
            className="pointer-events-none absolute inset-y-0 w-0.5 bg-foreground/50"
            style={{ right: right(marker.at) }}
          />
        ))}
      </div>
      <div
        aria-hidden
        className="relative h-3.5 text-[0.625rem] text-muted-foreground tabular-nums"
      >
        {segments.map(
          (segment) =>
            segment.label && (
              <span
                key={segment.key}
                className={cn(
                  "absolute top-0 translate-x-1/2 leading-none",
                  !segment.keyLabel && "hidden sm:inline"
                )}
                style={{ right: right(segment.start + segment.words / 2) }}
              >
                {segment.label}
              </span>
            )
        )}
      </div>
      <div className="flex justify-between gap-3 text-xs text-muted-foreground">
        <span className="truncate">{edges[0]}</span>
        <span className="shrink-0">{edges[1]}</span>
        <span className="truncate text-right">{edges[2]}</span>
      </div>
    </div>
  );
}

function chapterName(chapters: QuranChapter[], id: number) {
  return chapters.find((c) => c.id === id)?.nameSimple ?? `Sourate ${id}`;
}

// Juz dont le numéro reste affiché sous la barre sur un écran étroit.
const KEY_JUZ = new Set([1, 5, 10, 15, 20, 25, 30]);

// Le Qur'an entier : Al-Fatiha à droite, An-Nas à gauche, chaque verset à sa
// place au prorata de ses mots ; les traits fins séparent les 30 juz.
export function QuranMapBar({
  statusMap,
  progress,
  chapters,
  readerQuery,
}: {
  statusMap: Record<string, MemorizationStatus>;
  progress: QuranProgress;
  chapters: QuranChapter[];
  readerQuery?: string;
}) {
  const segments = JUZ_MAP_SECTIONS.map((section) => {
    const juz = progress.juz[section.number - 1];
    return {
      key: section.number,
      start: section.start,
      words: section.words,
      href: readerHref(juz.start[0], juz.start[1], readerQuery),
      title: `Juz ${section.number} · ${
        juz.complete ? "terminé" : `${formatSectionPercent(juz)} maîtrisé`
      }`,
      label: String(section.number),
      keyLabel: KEY_JUZ.has(section.number),
    };
  });

  return (
    <MapBar
      runs={computeQuranMapRuns(statusMap)}
      rangeStart={0}
      rangeWords={QURAN_WORD_COUNT}
      segments={segments}
      edges={[
        `114. ${chapterName(chapters, 114)}`,
        "Juz",
        `1. ${chapterName(chapters, 1)}`,
      ]}
    />
  );
}

// Le même zoom sur un seul juz : ses sourates à la place des juz, et un
// trait plus marqué entre ses deux hizb. Un objectif proche, qui avance à
// chaque récitation, là où le pourcentage du Qur'an entier bouge peu.
export function JuzMapCard({
  juzNumber,
  statusMap,
  progress,
  chapters,
  readerQuery,
  title,
}: {
  juzNumber: number;
  statusMap: Record<string, MemorizationStatus>;
  progress: QuranProgress;
  chapters: QuranChapter[];
  readerQuery?: string;
  title: string;
}) {
  const juz = progress.juz[juzNumber - 1];
  const section = JUZ_MAP_SECTIONS[juzNumber - 1];
  const firstHizb = progress.hizb[juzNumber * 2 - 2];
  const inJuz = clipToRange(CHAPTER_MAP_SECTIONS, section.start, section.words);
  const segments = inJuz.map((chapter) => ({
    key: chapter.number,
    start: chapter.start,
    words: chapter.words,
    href: readerHref(
      chapter.number,
      chapter.number === juz.start[0] ? juz.start[1] : 1,
      readerQuery
    ),
    title: `${chapter.number}. ${chapterName(chapters, chapter.number)}`,
    // Numéro seulement quand la sourate a la place de l'afficher.
    label:
      chapter.words / section.words >= 0.035 ? String(chapter.number) : undefined,
    keyLabel: chapter.words / section.words >= 0.08,
  }));
  const first = inJuz[0];
  const last = inJuz[inJuz.length - 1];

  return (
    <section className="flex flex-col gap-3 rounded-xl border p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className="font-heading text-lg font-semibold">{title}</h2>
        <p className="text-sm text-muted-foreground tabular-nums">
          {juz.complete
            ? "Terminé"
            : `${formatSectionPercent(juz)} maîtrisé · ${juz.versesMaitrise}/${juz.verses} versets`}
        </p>
      </div>
      <MapBar
        runs={clipToRange(computeQuranMapRuns(statusMap), section.start, section.words)}
        rangeStart={section.start}
        rangeWords={section.words}
        segments={segments}
        markers={[
          {
            at: section.start + firstHizb.words,
            label: `Début du hizb ${firstHizb.number + 1}`,
          },
        ]}
        edges={[
          `${last.number}. ${chapterName(chapters, last.number)}`,
          `Hizb ${firstHizb.number} et ${firstHizb.number + 1}`,
          `${first.number}. ${chapterName(chapters, first.number)}`,
        ]}
      />
    </section>
  );
}
