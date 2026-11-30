import type { Metadata } from "next";

import { QuranReader } from "@/components/public/quran-reader";
import { RecitationMarker } from "@/components/recitation/recitation-marker";
import { RecitationStudentPicker } from "@/components/recitation/recitation-student-picker";
import { getCurrentProfile } from "@/lib/auth/get-session";
import { getMemorizationStatus } from "@/lib/db/queries/quran-memorization";
import {
  getRecitationStudent,
  getRecitationStudentClassId,
  getRecitationStudents,
  getRemarksForUser,
} from "@/lib/db/queries/recitation-remarks";
import { getChapters } from "@/lib/quran/queries";
import { getVersePageNumber } from "@/lib/quran/verse-page";

export const metadata: Metadata = {
  title: "Qur'an — Taalib",
  description: "Lire le Qur'an, sourate par sourate, verset par verset.",
};

type Props = {
  searchParams: Promise<{ sourate?: string; verset?: string; eleve?: string }>;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function CoranPage({ searchParams }: Props) {
  const params = await searchParams;
  const [chapters, profile] = await Promise.all([
    getChapters(),
    getCurrentProfile(),
  ]);
  const isAdmin = profile?.role === "admin";

  // Mode marquage : un admin qui a choisi un élève (?eleve=) voit et modifie
  // le suivi de cet élève. Tout ce qui le concerne n'est chargé (et rendu)
  // que pour un admin : un élève n'en voit jamais rien.
  const student =
    isAdmin && params.eleve && UUID.test(params.eleve)
      ? await getRecitationStudent(params.eleve)
      : null;
  const subjectId = student?.id ?? profile?.id ?? null;

  const [memorizationStatus, remarks, students, studentClassId] =
    await Promise.all([
      getMemorizationStatus(subjectId),
      getRemarksForUser(subjectId),
      isAdmin ? getRecitationStudents() : Promise.resolve([]),
      student ? getRecitationStudentClassId(student.id) : null,
    ]);

  const requestedChapterId = Number(params.sourate);
  const chapter =
    chapters.find((c) => c.id === requestedChapterId) ?? chapters[0];

  const requestedVerseNumber = Number(params.verset);
  const verseNumber =
    Number.isInteger(requestedVerseNumber) &&
    requestedVerseNumber >= 1 &&
    requestedVerseNumber <= chapter.versesCount
      ? requestedVerseNumber
      : 1;

  const readerProps = {
    chapters,
    initialPage: getVersePageNumber(chapter.id, verseNumber),
    initialChapterId: chapter.id,
    initialVerseNumber: verseNumber,
    isAuthenticated: profile !== null,
    hasExplicitPosition:
      params.sourate !== undefined ||
      params.verset !== undefined ||
      student !== null,
  };

  return (
    // -mt-12 annule le padding haut de <main> : la barre d'outils du lecteur
    // est collée sous l'en-tête dès le départ, comme une fois la page défilée.
    <div className="animate-in fade-in -mt-12 duration-300">
      <h1 className="sr-only">Qur&apos;an</h1>
      {student ? (
        <RecitationMarker
          // Changer d'élève repart d'un état propre.
          key={student.id}
          {...readerProps}
          student={student}
          students={students}
          initialStatus={memorizationStatus}
          initialRemarks={remarks}
          // Le suivi de l'élève est sur sa fiche (dashboard), rangée sous sa
          // classe : sans classe, pas de lien plutôt qu'un lien vers le
          // parcours de l'admin.
          progressLink={
            studentClassId
              ? {
                  href: `/dashboard/classes/${studentClassId}/etudiants/${student.id}`,
                  label: "Fiche de l'élève",
                }
              : null
          }
        />
      ) : (
        <QuranReader
          {...readerProps}
          memorizationStatus={memorizationStatus}
          remarks={remarks}
          toolbarExtra={
            isAdmin ? (
              <RecitationStudentPicker key="recitation" students={students} />
            ) : null
          }
        />
      )}
    </div>
  );
}
