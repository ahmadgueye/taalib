import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  getChapters: vi.fn(),
  insertValues: vi.fn(),
  onConflict: vi.fn(),
  deleteWhere: vi.fn(),
  updateSet: vi.fn(),
  updateReturning: vi.fn(),
  txInserts: [] as { values: unknown; conflict: unknown }[],
}));

vi.mock("@/lib/auth/get-session", () => ({
  requireAdmin: mocks.requireAdmin,
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/quran/queries", () => ({ getChapters: mocks.getChapters }));

const remarkRow = {
  id: "11111111-1111-4111-8111-111111111111",
  userId: "22222222-2222-4222-8222-222222222222",
  authorId: "admin-1",
  chapterId: 30,
  verseStart: 12,
  verseEnd: 12,
  wordPosition: 3,
  body: "Oubli du mot",
  resolvedAt: null as Date | null,
  createdAt: new Date("2026-11-24T10:00:00Z"),
  updatedAt: new Date("2026-11-24T10:00:00Z"),
};

vi.mock("@/lib/db", () => {
  const insertInto = (record?: (entry: { values: unknown; conflict: unknown }) => void) => () => ({
    values: (values: unknown) => {
      mocks.insertValues(values);
      const entry = { values, conflict: undefined as unknown };
      record?.(entry);
      return {
        onConflictDoUpdate: async (conflict: unknown) => {
          entry.conflict = conflict;
          mocks.onConflict(conflict);
        },
        returning: async () => [{ ...remarkRow, ...(values as object) }],
      };
    },
  });
  return {
    db: {
      insert: insertInto(),
      delete: () => ({ where: mocks.deleteWhere }),
      update: () => ({
        set: (values: unknown) => {
          mocks.updateSet(values);
          return { where: () => ({ returning: mocks.updateReturning }) };
        },
      }),
      transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({ insert: insertInto((entry) => mocks.txInserts.push(entry)) }),
    },
  };
});

import {
  addRemark,
  setRemarkResolved,
  setVersesStatus,
} from "@/lib/actions/recitation";

const student = remarkRow.userId;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.txInserts.length = 0;
  mocks.requireAdmin.mockResolvedValue({ id: "admin-1", role: "admin" });
  mocks.getChapters.mockResolvedValue([
    { id: 30, nameSimple: "Ar-Rum", versesCount: 60 },
  ]);
  mocks.updateReturning.mockResolvedValue([remarkRow]);
});

describe("setVersesStatus", () => {
  it("refuses a non-admin before touching anything", async () => {
    mocks.requireAdmin.mockRejectedValue(new Error("Accès refusé"));
    await expect(setVersesStatus(student, 30, 1, 5, "maitrise")).rejects.toThrow(
      "Accès refusé"
    );
    expect(mocks.insertValues).not.toHaveBeenCalled();
  });

  it.each([
    [0, 1, 5],
    [30, 0, 5],
    [30, 6, 5],
    [30, 1.5, 5],
  ])("rejects an invalid range %s:%s-%s", async (chapter, from, to) => {
    expect((await setVersesStatus(student, chapter, from, to, "maitrise")).error).toBe(
      "Plage de versets invalide."
    );
    expect(mocks.insertValues).not.toHaveBeenCalled();
  });

  it("rejects a range past the end of the sourate", async () => {
    expect((await setVersesStatus(student, 30, 50, 61, "maitrise")).error).toBe(
      "Ar-Rum ne compte que 60 versets."
    );
  });

  it("rejects a student id that is not a uuid", async () => {
    expect((await setVersesStatus("x", 30, 1, 2, "maitrise")).error).toBeTruthy();
  });

  it("upserts the whole range for the student in one statement", async () => {
    expect(await setVersesStatus(student, 30, 1, 25, "maitrise")).toEqual({});
    expect(mocks.insertValues).toHaveBeenCalledTimes(1);
    const rows = mocks.insertValues.mock.calls[0][0] as { verseKey: string; userId: string }[];
    expect(rows).toHaveLength(25);
    expect(rows[0]).toMatchObject({ userId: student, verseKey: "30:1", status: "maitrise" });
    expect(rows[24].verseKey).toBe("30:25");
    expect(mocks.onConflict).toHaveBeenCalled();
  });

  it("clears the range when the status is null", async () => {
    await setVersesStatus(student, 30, 10, 12, null);
    expect(mocks.deleteWhere).toHaveBeenCalledTimes(1);
    expect(mocks.insertValues).not.toHaveBeenCalled();
  });
});

describe("addRemark", () => {
  const base = {
    userId: student,
    chapterId: 30,
    verseStart: 12,
    verseEnd: 12,
    wordPosition: null,
    body: "  Attention au madd  ",
  };

  it("refuses a non-admin", async () => {
    mocks.requireAdmin.mockRejectedValue(new Error("Accès refusé"));
    await expect(addRemark(base)).rejects.toThrow("Accès refusé");
  });

  it("rejects an empty remark", async () => {
    expect((await addRemark({ ...base, body: "   " })).error).toBe("La remarque est vide.");
  });

  it.each([
    [{ verseStart: null, verseEnd: 3 }],
    [{ verseStart: 5, verseEnd: 4 }],
    [{ verseStart: 5, verseEnd: 6, wordPosition: 2 }],
    [{ verseStart: null, verseEnd: null, wordPosition: 1 }],
  ])("rejects inconsistent verses %o", async (patch) => {
    expect((await addRemark({ ...base, ...patch })).error).toBe("Versets invalides.");
  });

  it("stores a verse remark with its author and leaves the status alone", async () => {
    const result = await addRemark(base);
    expect(result.error).toBeUndefined();
    expect(mocks.txInserts).toHaveLength(1);
    expect(mocks.txInserts[0].values).toMatchObject({
      authorId: "admin-1",
      body: "Attention au madd",
    });
    expect(result.remark).toMatchObject({ chapterId: 30, verseStart: 12 });
    expect(typeof result.remark?.createdAt).toBe("string");
  });

  it("accepts a remark on the whole sourate", async () => {
    const result = await addRemark({
      ...base,
      verseStart: null,
      verseEnd: null,
    });
    expect(result.error).toBeUndefined();
  });

  it("marks the verse « à renforcer » when a word is targeted", async () => {
    await addRemark({ ...base, wordPosition: 3 });
    expect(mocks.txInserts).toHaveLength(2);
    expect(mocks.txInserts[1].values).toMatchObject({
      userId: student,
      verseKey: "30:12",
      status: "a_renforcer",
    });
    expect(mocks.txInserts[1].conflict).toMatchObject({
      set: { status: "a_renforcer" },
    });
  });
});

describe("setRemarkResolved", () => {
  it("sets and clears resolvedAt", async () => {
    await setRemarkResolved(remarkRow.id, true);
    expect(mocks.updateSet.mock.calls[0][0].resolvedAt).toBeInstanceOf(Date);
    await setRemarkResolved(remarkRow.id, false);
    expect(mocks.updateSet.mock.calls[1][0].resolvedAt).toBeNull();
  });

  it("reports a missing remark", async () => {
    mocks.updateReturning.mockResolvedValue([]);
    expect((await setRemarkResolved(remarkRow.id, true)).error).toBe(
      "Remarque introuvable."
    );
  });
});
