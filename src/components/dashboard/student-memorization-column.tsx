import { MessageSquareText } from "lucide-react";

import {
  MemorizationOverview,
  MemorizationShortlists,
} from "@/components/public/memorization-dashboard";
import { JuzMapCard, QuranMapBar } from "@/components/public/quran-map-bar";
import { RemarkGroups } from "@/components/public/remark-groups";
import type { MemorizationStatus } from "@/lib/db/schema";
import type { RecitationRemark } from "@/lib/quran/recitation-remarks";
import { currentJuz, type QuranProgress } from "@/lib/quran/sections";
import type { QuranChapter } from "@/lib/quran/types";

// Remarques encore ouvertes, regroupées par sourate : le détail (modifier,
// régler) se fait dans le lecteur en mode marquage.
function OpenRemarks({
  remarks,
  chapters,
  readerQuery,
}: {
  remarks: RecitationRemark[];
  chapters: QuranChapter[];
  readerQuery: string;
}) {
  const open = remarks.filter((r) => r.resolvedAt === null);
  const resolvedCount = remarks.length - open.length;

  return (
    <section className="rounded-xl border p-4">
      <h3 className="flex items-center gap-2 text-sm font-medium">
        <MessageSquareText className="size-4 text-muted-foreground" />
        Remarques ouvertes
        <span className="text-muted-foreground tabular-nums">({open.length})</span>
      </h3>
      {open.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">
          Aucune remarque à travailler
          {resolvedCount > 0 && ` · ${resolvedCount} réglée${resolvedCount > 1 ? "s" : ""}`}.
        </p>
      ) : (
        <div className="mt-3">
          <RemarkGroups remarks={open} chapters={chapters} readerQuery={readerQuery} />
        </div>
      )}
    </section>
  );
}

// Colonne Mémorisation de la fiche élève : aperçu avec la carte du Qur'an
// (où se trouve chaque verset maîtrisé, juz par juz), la même carte zoomée
// sur le juz en cours, remarques ouvertes et sourates sur lesquelles revenir. Chaque lien ouvre le
// lecteur en mode marquage pour cet élève.
export function StudentMemorizationColumn({
  userId,
  chapters,
  statusMap,
  progress,
  recentActivity,
  remarks,
  lastVerseKey,
}: {
  userId: string;
  chapters: QuranChapter[];
  statusMap: Record<string, MemorizationStatus>;
  progress: QuranProgress;
  recentActivity: Record<number, string>;
  remarks: RecitationRemark[];
  lastVerseKey: string | null;
}) {
  const readerQuery = `eleve=${userId}`;
  const juzNumber = currentJuz(lastVerseKey);
  return (
    <div className="flex flex-col gap-4">
      <MemorizationOverview
        chapters={chapters}
        statusMap={statusMap}
        progress={progress}
        bar={
          <QuranMapBar
            statusMap={statusMap}
            progress={progress}
            chapters={chapters}
            readerQuery={readerQuery}
          />
        }
      />
      <JuzMapCard
        juzNumber={juzNumber}
        title={`Juz ${juzNumber} ${progress.juz[juzNumber - 1].complete ? "terminé" : "en cours"}`}
        statusMap={statusMap}
        progress={progress}
        chapters={chapters}
        readerQuery={readerQuery}
      />
      <OpenRemarks remarks={remarks} chapters={chapters} readerQuery={readerQuery} />
      <MemorizationShortlists
        chapters={chapters}
        statusMap={statusMap}
        recentActivity={recentActivity}
        readerQuery={readerQuery}
      />
    </div>
  );
}
