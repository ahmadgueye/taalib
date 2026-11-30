import { JuzProgressGrid } from "@/components/public/juz-progress-grid";
import {
  MemorizationOverview,
  MemorizationShortlists,
} from "@/components/public/memorization-dashboard";
import { MemorizationSummary } from "@/components/public/memorization-summary";
import {
  MemorizationTabs,
  type MemorizationTab,
} from "@/components/public/memorization-tabs";
import { JuzMapCard, QuranMapBar } from "@/components/public/quran-map-bar";
import { RecitationRemarksPanel } from "@/components/public/recitation-remarks-panel";
import type { MemorizationStatus } from "@/lib/db/schema";
import { computeQuranProgress, currentJuz } from "@/lib/quran/sections";
import type { RecitationRemark } from "@/lib/quran/recitation-remarks";
import type { QuranChapter } from "@/lib/quran/types";

// Vue élève de /memorisation, en lecture seule : la progression est mise à
// jour après chaque récitation. L'aperçu (où j'en suis, quoi retravailler)
// s'ouvre par défaut ; le détail par juz et par sourate a chacun son onglet.
export function MemorizationWorkspace({
  chapters,
  statusMap,
  recentActivity,
  remarks,
  lastVerseKey,
  defaultTab,
}: {
  chapters: QuranChapter[];
  statusMap: Record<string, MemorizationStatus>;
  recentActivity: Record<number, string>;
  remarks: RecitationRemark[];
  lastVerseKey: string | null;
  defaultTab: MemorizationTab;
}) {
  const progress = computeQuranProgress(statusMap);
  const juzNumber = currentJuz(lastVerseKey);
  return (
    <MemorizationTabs
      defaultTab={defaultTab}
      apercu={
        <div className="flex flex-col gap-6">
          <MemorizationOverview
            chapters={chapters}
            statusMap={statusMap}
            progress={progress}
            bar={
              <QuranMapBar
                statusMap={statusMap}
                progress={progress}
                chapters={chapters}
              />
            }
          />
          <JuzMapCard
            juzNumber={juzNumber}
            title={`Juz ${juzNumber} ${progress.juz[juzNumber - 1].complete ? "terminé" : "en cours"}`}
            statusMap={statusMap}
            progress={progress}
            chapters={chapters}
          />
          <RecitationRemarksPanel remarks={remarks} chapters={chapters} />
          <MemorizationShortlists
            chapters={chapters}
            statusMap={statusMap}
            recentActivity={recentActivity}
          />
        </div>
      }
      juz={<JuzProgressGrid progress={progress} chapters={chapters} />}
      sourates={<MemorizationSummary chapters={chapters} statusMap={statusMap} />}
    />
  );
}
