import type { MemorizationStatus } from "@/lib/db/schema";
import {
  HIZB_FIRST_VERSES,
  VERSE_WORD_COUNTS,
} from "@/lib/quran/quran-structure";

export const HIZB_COUNT = 60;
export const JUZ_COUNT = 30;

type VerseRef = readonly [chapterId: number, verseNumber: number];

function compareVerses(a: VerseRef, b: VerseRef) {
  return a[0] - b[0] || a[1] - b[1];
}

export function verseWordCount(chapterId: number, verseNumber: number): number {
  return VERSE_WORD_COUNTS[chapterId - 1]?.[verseNumber - 1] ?? 0;
}

// Hizb (1 à 60) d'un verset : le dernier hizb qui commence avant lui.
export function hizbOfVerse(chapterId: number, verseNumber: number): number {
  const verse: VerseRef = [chapterId, verseNumber];
  let low = 0;
  let high = HIZB_FIRST_VERSES.length - 1;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (compareVerses(HIZB_FIRST_VERSES[mid], verse) <= 0) low = mid;
    else high = mid - 1;
  }
  return low + 1;
}

export function juzOfHizb(hizb: number): number {
  return Math.ceil(hizb / 2);
}

export type SectionBounds = {
  number: number;
  start: VerseRef;
  end: VerseRef;
  words: number;
  verses: number;
};

function lastVerseBefore([chapterId, verseNumber]: VerseRef): VerseRef {
  if (verseNumber > 1) return [chapterId, verseNumber - 1];
  return [chapterId - 1, VERSE_WORD_COUNTS[chapterId - 2].length];
}

// Limites, mots et versets de chaque hizb, calculés une fois au chargement.
export const HIZB_BOUNDS: readonly SectionBounds[] = (() => {
  const bounds: SectionBounds[] = HIZB_FIRST_VERSES.map((start, i) => ({
    number: i + 1,
    start,
    end:
      i + 1 < HIZB_FIRST_VERSES.length
        ? lastVerseBefore(HIZB_FIRST_VERSES[i + 1])
        : [114, VERSE_WORD_COUNTS[113].length],
    words: 0,
    verses: 0,
  }));
  let hizb = 0;
  VERSE_WORD_COUNTS.forEach((counts, chapterIndex) => {
    counts.forEach((words, verseIndex) => {
      const next = HIZB_FIRST_VERSES[hizb + 1];
      if (next && next[0] === chapterIndex + 1 && next[1] === verseIndex + 1) {
        hizb += 1;
      }
      bounds[hizb].words += words;
      bounds[hizb].verses += 1;
    });
  });
  return bounds;
})();

export const JUZ_BOUNDS: readonly SectionBounds[] = Array.from(
  { length: JUZ_COUNT },
  (_, i) => {
    const first = HIZB_BOUNDS[i * 2];
    const second = HIZB_BOUNDS[i * 2 + 1];
    return {
      number: i + 1,
      start: first.start,
      end: second.end,
      words: first.words + second.words,
      verses: first.verses + second.verses,
    };
  }
);

export const QURAN_WORD_COUNT = HIZB_BOUNDS.reduce((n, h) => n + h.words, 0);

// Mots par statut. `nonCommence` complète jusqu'au total.
export type WordProgressBreakdown = {
  maitrise: number;
  enCours: number;
  aRenforcer: number;
  nonCommence: number;
  total: number;
};

export type SectionProgress = SectionBounds &
  WordProgressBreakdown & {
    // Versets maîtrisés : la section est terminée quand ils y sont tous.
    versesMaitrise: number;
    complete: boolean;
  };

export type QuranProgress = {
  global: WordProgressBreakdown;
  juz: SectionProgress[];
  hizb: SectionProgress[];
};

type Tally = { maitrise: number; enCours: number; aRenforcer: number; versesMaitrise: number };

function emptyTally(): Tally {
  return { maitrise: 0, enCours: 0, aRenforcer: 0, versesMaitrise: 0 };
}

function toProgress(bounds: SectionBounds, tally: Tally): SectionProgress {
  return {
    ...bounds,
    maitrise: tally.maitrise,
    enCours: tally.enCours,
    aRenforcer: tally.aRenforcer,
    nonCommence: bounds.words - tally.maitrise - tally.enCours - tally.aRenforcer,
    total: bounds.words,
    versesMaitrise: tally.versesMaitrise,
    complete: tally.versesMaitrise === bounds.verses,
  };
}

function addTo(tally: Tally, status: MemorizationStatus, words: number) {
  if (status === "maitrise") {
    tally.maitrise += words;
    tally.versesMaitrise += 1;
  } else if (status === "en_cours") tally.enCours += words;
  else tally.aRenforcer += words;
}

// Progression au mot près, sur tout le Qur'an et par hizb et par juz. Seuls
// les versets suivis sont parcourus.
export function computeQuranProgress(
  statusMap: Record<string, MemorizationStatus>
): QuranProgress {
  const hizbTallies = Array.from({ length: HIZB_COUNT }, emptyTally);
  for (const [verseKey, status] of Object.entries(statusMap)) {
    const [chapterId, verseNumber] = verseKey.split(":").map(Number);
    const words = verseWordCount(chapterId, verseNumber);
    if (words === 0) continue;
    addTo(hizbTallies[hizbOfVerse(chapterId, verseNumber) - 1], status, words);
  }

  const hizb = HIZB_BOUNDS.map((bounds, i) => toProgress(bounds, hizbTallies[i]));
  const juz = JUZ_BOUNDS.map((bounds, i) => {
    const [a, b] = [hizbTallies[i * 2], hizbTallies[i * 2 + 1]];
    return toProgress(bounds, {
      maitrise: a.maitrise + b.maitrise,
      enCours: a.enCours + b.enCours,
      aRenforcer: a.aRenforcer + b.aRenforcer,
      versesMaitrise: a.versesMaitrise + b.versesMaitrise,
    });
  });

  const global = hizb.reduce<WordProgressBreakdown>(
    (sum, h) => ({
      maitrise: sum.maitrise + h.maitrise,
      enCours: sum.enCours + h.enCours,
      aRenforcer: sum.aRenforcer + h.aRenforcer,
      nonCommence: sum.nonCommence + h.nonCommence,
      total: sum.total + h.total,
    }),
    { maitrise: 0, enCours: 0, aRenforcer: 0, nonCommence: 0, total: 0 }
  );

  return { global, juz, hizb };
}

export function sectionPercent(progress: WordProgressBreakdown): number {
  return progress.total > 0 ? (progress.maitrise / progress.total) * 100 : 0;
}

// Juz affiché en premier sur /compte : celui du dernier verset marqué, ou
// le juz 30 (Amma), par lequel la plupart commencent.
export function currentJuz(lastVerseKey: string | null): number {
  if (!lastVerseKey) return JUZ_COUNT;
  const [chapterId, verseNumber] = lastVerseKey.split(":").map(Number);
  if (!verseWordCount(chapterId, verseNumber)) return JUZ_COUNT;
  return juzOfHizb(hizbOfVerse(chapterId, verseNumber));
}
