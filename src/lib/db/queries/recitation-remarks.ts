import { and, desc, eq, sql } from "drizzle-orm";

import { db } from "@/lib/db";
import { classMembers, profiles, recitationRemarks } from "@/lib/db/schema";
import {
  compareRemarks,
  type RecitationRemark,
} from "@/lib/quran/recitation-remarks";

type RemarkRow = typeof recitationRemarks.$inferSelect;

export function toRecitationRemark(row: RemarkRow): RecitationRemark {
  return {
    id: row.id,
    chapterId: row.chapterId,
    verseStart: row.verseStart,
    verseEnd: row.verseEnd,
    wordPosition: row.wordPosition,
    body: row.body,
    resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

// Toutes les remarques d'un élève (ouvertes et réglées), triées sourate →
// verset → plus récente. Volume faible par élève : pas de pagination.
export async function getRemarksForUser(
  userId: string | null
): Promise<RecitationRemark[]> {
  if (!userId) return [];

  const rows = await db
    .select()
    .from(recitationRemarks)
    .where(eq(recitationRemarks.userId, userId));

  return rows.map(toRecitationRemark).sort(compareRemarks);
}

export type RecitationStudent = { id: string; name: string; email: string };

function studentName(row: {
  firstName: string | null;
  lastName: string | null;
  fullName: string | null;
  email: string;
}) {
  const parts = [row.firstName, row.lastName].filter(Boolean).join(" ").trim();
  return parts || row.fullName?.trim() || row.email;
}

// Élèves qu'on peut choisir dans le mode marquage du lecteur : tous les
// comptes sans rôle d'équipe, triés par nom.
export async function getRecitationStudents(): Promise<RecitationStudent[]> {
  const rows = await db
    .select({
      id: profiles.id,
      email: profiles.email,
      fullName: profiles.fullName,
      firstName: profiles.firstName,
      lastName: profiles.lastName,
    })
    .from(profiles)
    .where(eq(profiles.role, "viewer"));

  return rows
    .map((row) => ({ id: row.id, email: row.email, name: studentName(row) }))
    .sort((a, b) => a.name.localeCompare(b.name, "fr"));
}

export async function getRecitationStudent(
  userId: string
): Promise<RecitationStudent | null> {
  const [row] = await db
    .select({
      id: profiles.id,
      email: profiles.email,
      fullName: profiles.fullName,
      firstName: profiles.firstName,
      lastName: profiles.lastName,
    })
    .from(profiles)
    .where(and(eq(profiles.id, userId), eq(profiles.role, "viewer")))
    .limit(1);
  return row ? { id: row.id, email: row.email, name: studentName(row) } : null;
}

// Classe de l'élève dont la fiche (dashboard) suit sa mémorisation : sa classe
// en cours, sinon la plus récente qu'il a terminée ; null s'il n'en a aucune.
export async function getRecitationStudentClassId(
  userId: string
): Promise<string | null> {
  const [row] = await db
    .select({ classId: classMembers.classId })
    .from(classMembers)
    .where(eq(classMembers.userId, userId))
    .orderBy(sql`${classMembers.leftAt} is not null`, desc(classMembers.joinedAt))
    .limit(1);
  return row?.classId ?? null;
}
