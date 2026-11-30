import type { MemorizationStatus } from "@/lib/db/schema";
import { VERSE_WORD_COUNTS } from "@/lib/quran/quran-structure";
import { JUZ_BOUNDS, QURAN_WORD_COUNT } from "@/lib/quran/sections";

// Carte du Qur'an sur une seule barre : chaque verset y occupe une place
// proportionnelle à son nombre de mots, dans l'ordre du mushaf (1:1 au
// début, 114:6 à la fin). Les positions sont exprimées en mots depuis 1:1.

export type QuranMapRun = {
  status: MemorizationStatus;
  start: number;
  words: number;
};

export type QuranMapSection = {
  number: number;
  start: number;
  words: number;
};

// Versets consécutifs de même statut fusionnés en une seule plage : quelques
// dizaines d'éléments à dessiner au lieu de 6 236.
export function computeQuranMapRuns(
  statusMap: Record<string, MemorizationStatus>,
): QuranMapRun[] {
  const runs: QuranMapRun[] = [];
  let offset = 0;
  VERSE_WORD_COUNTS.forEach((verses, chapterIndex) => {
    verses.forEach((words, verseIndex) => {
      const status = statusMap[`${chapterIndex + 1}:${verseIndex + 1}`];
      if (status) {
        const last = runs.at(-1);
        if (last && last.status === status && last.start + last.words === offset) {
          last.words += words;
        } else {
          runs.push({ status, start: offset, words });
        }
      }
      offset += words;
    });
  });
  return runs;
}

// Place de chaque juz sur la barre (ils se suivent sans trou).
export const JUZ_MAP_SECTIONS: readonly QuranMapSection[] = (() => {
  let start = 0;
  return JUZ_BOUNDS.map((juz) => {
    const section = { number: juz.number, start, words: juz.words };
    start += juz.words;
    return section;
  });
})();

export function mapPercent(words: number, total = QURAN_WORD_COUNT): number {
  return (words / total) * 100;
}

// Place de chaque sourate sur la barre, dans l'ordre du mushaf.
export const CHAPTER_MAP_SECTIONS: readonly QuranMapSection[] = (() => {
  let start = 0;
  return VERSE_WORD_COUNTS.map((verses, index) => {
    const words = verses.reduce((n, w) => n + w, 0);
    const section = { number: index + 1, start, words };
    start += words;
    return section;
  });
})();

// Ne garde que ce qui tombe dans [start, start + words), coupé aux bords :
// sert à zoomer la carte sur un seul juz.
export function clipToRange<T extends { start: number; words: number }>(
  items: readonly T[],
  start: number,
  words: number,
): T[] {
  const end = start + words;
  return items.flatMap((item) => {
    const from = Math.max(item.start, start);
    const to = Math.min(item.start + item.words, end);
    return to > from ? [{ ...item, start: from, words: to - from }] : [];
  });
}
