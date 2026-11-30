import { describe, expect, it } from "vitest";

import { VERSE_WORD_COUNTS } from "@/lib/quran/quran-structure";
import {
  CHAPTER_MAP_SECTIONS,
  clipToRange,
  computeQuranMapRuns,
  JUZ_MAP_SECTIONS,
  mapPercent,
} from "@/lib/quran/quran-map";
import { QURAN_WORD_COUNT } from "@/lib/quran/sections";

const fatihaWords = VERSE_WORD_COUNTS[0].reduce((n, w) => n + w, 0);

describe("computeQuranMapRuns", () => {
  it("returns nothing for an empty map", () => {
    expect(computeQuranMapRuns({})).toEqual([]);
  });

  it("merges consecutive verses of the same status", () => {
    const runs = computeQuranMapRuns({
      "1:1": "maitrise",
      "1:2": "maitrise",
      "1:3": "a_renforcer",
    });
    expect(runs).toEqual([
      { status: "maitrise", start: 0, words: 8 },
      { status: "a_renforcer", start: 8, words: 2 },
    ]);
  });

  it("does not merge across an untracked verse", () => {
    const runs = computeQuranMapRuns({ "1:1": "maitrise", "1:3": "maitrise" });
    expect(runs).toHaveLength(2);
    expect(runs[1].start).toBe(8);
  });

  it("merges across the boundary between two sourates", () => {
    const runs = computeQuranMapRuns({ "1:7": "maitrise", "2:1": "maitrise" });
    expect(runs).toEqual([
      { status: "maitrise", start: fatihaWords - 9, words: 9 + 1 },
    ]);
  });

  it("places the last verse at the very end", () => {
    const [run] = computeQuranMapRuns({ "114:6": "maitrise" });
    expect(run.start + run.words).toBe(QURAN_WORD_COUNT);
  });
});

describe("JUZ_MAP_SECTIONS", () => {
  it("covers the whole Quran without gaps", () => {
    expect(JUZ_MAP_SECTIONS).toHaveLength(30);
    expect(JUZ_MAP_SECTIONS[0].start).toBe(0);
    for (let i = 1; i < 30; i++) {
      const prev = JUZ_MAP_SECTIONS[i - 1];
      expect(JUZ_MAP_SECTIONS[i].start).toBe(prev.start + prev.words);
    }
    const last = JUZ_MAP_SECTIONS[29];
    expect(mapPercent(last.start + last.words)).toBeCloseTo(100);
  });
});

describe("CHAPTER_MAP_SECTIONS", () => {
  it("ends at the last word of the Quran", () => {
    const last = CHAPTER_MAP_SECTIONS[113];
    expect(CHAPTER_MAP_SECTIONS).toHaveLength(114);
    expect(last.start + last.words).toBe(QURAN_WORD_COUNT);
    expect(CHAPTER_MAP_SECTIONS[1].start).toBe(fatihaWords);
  });
});

describe("clipToRange", () => {
  it("keeps the part of each item inside the range", () => {
    const juz30 = JUZ_MAP_SECTIONS[29];
    const chapters = clipToRange(CHAPTER_MAP_SECTIONS, juz30.start, juz30.words);
    expect(chapters.map((c) => c.number)).toEqual(
      Array.from({ length: 37 }, (_, i) => 78 + i)
    );
    expect(chapters.reduce((n, c) => n + c.words, 0)).toBe(juz30.words);
  });

  it("cuts a sourate that straddles two juz", () => {
    const juz1 = JUZ_MAP_SECTIONS[0];
    const chapters = clipToRange(CHAPTER_MAP_SECTIONS, juz1.start, juz1.words);
    expect(chapters.map((c) => c.number)).toEqual([1, 2]);
    expect(chapters[1].words).toBeLessThan(CHAPTER_MAP_SECTIONS[1].words);
  });

  it("clips runs to the edges", () => {
    const runs = computeQuranMapRuns({ "1:7": "maitrise", "2:1": "maitrise" });
    expect(clipToRange(runs, fatihaWords, 100)).toEqual([
      { status: "maitrise", start: fatihaWords, words: 1 },
    ]);
  });
});
