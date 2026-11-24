import { describe, expect, it } from "vitest";

import {
  HIZB_FIRST_VERSES,
  VERSE_WORD_COUNTS,
} from "@/lib/quran/quran-structure";
import {
  computeQuranProgress,
  currentJuz,
  HIZB_BOUNDS,
  hizbOfVerse,
  JUZ_BOUNDS,
  QURAN_WORD_COUNT,
  sectionPercent,
} from "@/lib/quran/sections";
import type { MemorizationStatus } from "@/lib/db/schema";

// Tous les versets d'une plage (bornes incluses), avec le même statut.
function range(
  chapterId: number,
  from: number,
  to: number,
  status: MemorizationStatus = "maitrise"
): Record<string, MemorizationStatus> {
  const map: Record<string, MemorizationStatus> = {};
  for (let v = from; v <= to; v++) map[`${chapterId}:${v}`] = status;
  return map;
}

describe("structure du Qur'an", () => {
  it("couvre les 6 236 versets des 114 sourates et 77 429 mots", () => {
    expect(VERSE_WORD_COUNTS).toHaveLength(114);
    expect(VERSE_WORD_COUNTS.flat()).toHaveLength(6236);
    expect(VERSE_WORD_COUNTS.flat().every((n) => n > 0)).toBe(true);
    expect(QURAN_WORD_COUNT).toBe(77429);
    expect(VERSE_WORD_COUNTS[0]).toEqual([4, 4, 2, 3, 4, 3, 9]);
  });

  it("a 60 hizb dans l'ordre, sans trou ni chevauchement", () => {
    expect(HIZB_FIRST_VERSES).toHaveLength(60);
    expect(HIZB_BOUNDS.reduce((n, h) => n + h.verses, 0)).toBe(6236);
    expect(JUZ_BOUNDS.reduce((n, j) => n + j.words, 0)).toBe(77429);
    expect(HIZB_BOUNDS[1].end).toEqual([2, 141]);
    expect(HIZB_BOUNDS[0].end).toEqual([2, 74]);
  });

  it("place les limites connues", () => {
    expect(JUZ_BOUNDS[0].start).toEqual([1, 1]);
    expect(JUZ_BOUNDS[1].start).toEqual([2, 142]);
    expect(JUZ_BOUNDS[0].end).toEqual([2, 141]);
    expect(JUZ_BOUNDS[29].start).toEqual([78, 1]);
    expect(JUZ_BOUNDS[29].end).toEqual([114, 6]);
    expect(HIZB_BOUNDS[59].start).toEqual([87, 1]);
    expect(hizbOfVerse(1, 1)).toBe(1);
    expect(hizbOfVerse(2, 141)).toBe(2);
    expect(hizbOfVerse(2, 142)).toBe(3);
    expect(hizbOfVerse(86, 17)).toBe(59);
    expect(hizbOfVerse(114, 6)).toBe(60);
  });
});

describe("computeQuranProgress", () => {
  it("donne zéro partout sans suivi", () => {
    const progress = computeQuranProgress({});
    expect(progress.global).toEqual({
      maitrise: 0,
      enCours: 0,
      aRenforcer: 0,
      nonCommence: 77429,
      total: 77429,
    });
    expect(progress.juz.some((j) => j.complete)).toBe(false);
  });

  it("compte les mots exacts de chaque verset", () => {
    const progress = computeQuranProgress({
      "1:1": "maitrise",
      "1:7": "en_cours",
      "1:3": "a_renforcer",
    });
    expect(progress.global.maitrise).toBe(4);
    expect(progress.global.enCours).toBe(9);
    expect(progress.global.aRenforcer).toBe(2);
    expect(progress.hizb[0].maitrise).toBe(4);
    expect(progress.juz[0].nonCommence).toBe(JUZ_BOUNDS[0].words - 15);
  });

  it("répartit une sourate à cheval sur deux hizb (Al-Baqarah)", () => {
    const progress = computeQuranProgress(range(2, 70, 80));
    const words = (from: number, to: number) =>
      VERSE_WORD_COUNTS[1].slice(from - 1, to).reduce((a, b) => a + b, 0);
    expect(progress.hizb[0].maitrise).toBe(words(70, 74));
    expect(progress.hizb[1].maitrise).toBe(words(75, 80));
    expect(progress.juz[0].maitrise).toBe(words(70, 80));
  });

  it("marque un juz terminé seulement quand tous ses versets sont maîtrisés", () => {
    const amma: Record<string, MemorizationStatus> = {};
    for (let c = 78; c <= 114; c++) {
      Object.assign(amma, range(c, 1, VERSE_WORD_COUNTS[c - 1].length));
    }
    const done = computeQuranProgress(amma);
    expect(done.juz[29].complete).toBe(true);
    expect(done.hizb[58].complete && done.hizb[59].complete).toBe(true);
    expect(sectionPercent(done.juz[29])).toBe(100);

    const almost = computeQuranProgress({ ...amma, "114:6": "en_cours" });
    expect(almost.juz[29].complete).toBe(false);
    expect(almost.hizb[58].complete).toBe(true);
  });

  it("ignore les clés de verset inconnues", () => {
    expect(computeQuranProgress({ "1:99": "maitrise" }).global.maitrise).toBe(0);
  });
});

describe("currentJuz", () => {
  it("suit le dernier verset marqué, juz 30 par défaut", () => {
    expect(currentJuz(null)).toBe(30);
    expect(currentJuz("2:142")).toBe(2);
    expect(currentJuz("67:1")).toBe(29);
    expect(currentJuz("999:1")).toBe(30);
  });
});
