// Générateur ponctuel de src/lib/quran/quran-structure.ts — à lancer avec :
//   node --env-file=.env.local --import=tsx scripts/fetch-quran-structure.ts
// Lit les 114 sourates depuis l'API Quran Foundation (la même que le lecteur)
// et en tire le nombre de mots de chaque verset (marqueur de fin de verset
// exclu) et le premier verset de chacun des 60 hizb. Le Coran ne change pas :
// inutile de redemander ces données à l'API à chaque calcul de progression.
import { writeFileSync } from "node:fs";

import { quranFetch } from "@/lib/quran/client";

type VersesByChapterResponse = {
  verses: {
    verse_number: number;
    hizb_number: number;
    juz_number: number;
    words: { char_type_name: string }[];
  }[];
  pagination: { total_pages: number };
};

async function main() {
  const wordCounts: number[][] = [];
  const hizbStarts: [number, number][] = [];

  for (let chapterId = 1; chapterId <= 114; chapterId++) {
    const counts: number[] = [];
    let page = 1;
    let totalPages = 1;
    do {
      const data = await quranFetch<VersesByChapterResponse>(
        `/verses/by_chapter/${chapterId}`,
        { words: "true", word_fields: "char_type_name", per_page: 50, page },
        86400
      );
      for (const verse of data.verses) {
        counts.push(verse.words.filter((w) => w.char_type_name !== "end").length);
        if (verse.hizb_number === hizbStarts.length + 1) {
          if (verse.juz_number !== Math.ceil(verse.hizb_number / 2)) {
            throw new Error(
              `Juz inattendu en ${chapterId}:${verse.verse_number}`
            );
          }
          hizbStarts.push([chapterId, verse.verse_number]);
        } else if (verse.hizb_number !== hizbStarts.length) {
          throw new Error(`Hizb hors d'ordre en ${chapterId}:${verse.verse_number}`);
        }
      }
      totalPages = data.pagination.total_pages;
      page += 1;
    } while (page <= totalPages);
    wordCounts.push(counts);
    process.stderr.write(`${chapterId}: ${counts.length} versets\n`);
  }

  if (hizbStarts.length !== 60) {
    throw new Error(`${hizbStarts.length} hizb trouvés au lieu de 60`);
  }

  const body = [
    "// Généré par scripts/fetch-quran-structure.ts — ne pas modifier à la main.",
    "// Source : API Quran Foundation, même découpage que le mushaf du lecteur.",
    "",
    "// Nombre de mots de chaque verset (marqueur de fin de verset exclu) :",
    "// VERSE_WORD_COUNTS[sourate - 1][verset - 1].",
    "export const VERSE_WORD_COUNTS: readonly (readonly number[])[] = [",
    ...wordCounts.map((counts) => `  [${counts.join(",")}],`),
    "];",
    "",
    "// Premier verset (sourate, verset) de chacun des 60 hizb. Le juz n",
    "// regroupe les hizb 2n − 1 et 2n.",
    "export const HIZB_FIRST_VERSES: readonly (readonly [number, number])[] = [",
    ...Array.from({ length: 6 }, (_, row) =>
      "  " +
      hizbStarts
        .slice(row * 10, row * 10 + 10)
        .map(([c, v]) => `[${c}, ${v}]`)
        .join(", ") +
      ","
    ),
    "];",
    "",
  ].join("\n");

  writeFileSync("src/lib/quran/quran-structure.ts", body);
}

main();
