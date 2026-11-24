import { MemorizationDashboard } from "@/components/public/memorization-dashboard";
import { MemorizationSummary } from "@/components/public/memorization-summary";
import { RecitationRemarksPanel } from "@/components/public/recitation-remarks-panel";
import type { MemorizationStatus } from "@/lib/db/schema";
import type { RecitationRemark } from "@/lib/quran/recitation-remarks";
import type { QuranChapter } from "@/lib/quran/types";

// Vue élève de /memorisation, en lecture seule : la progression est mise à
// jour après chaque récitation.
export function MemorizationWorkspace({
  chapters,
  statusMap,
  recentActivity,
  remarks,
}: {
  chapters: QuranChapter[];
  statusMap: Record<string, MemorizationStatus>;
  recentActivity: Record<number, string>;
  remarks: RecitationRemark[];
}) {
  return (
    <div className="flex flex-col gap-8">
      <MemorizationDashboard
        chapters={chapters}
        statusMap={statusMap}
        recentActivity={recentActivity}
      />
      <RecitationRemarksPanel remarks={remarks} chapters={chapters} />
      <MemorizationSummary chapters={chapters} statusMap={statusMap} />
    </div>
  );
}
