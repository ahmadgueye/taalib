import type { Metadata } from "next";
import { redirect } from "next/navigation";

import type { MemorizationTab } from "@/components/public/memorization-tabs";
import { MemorizationWorkspace } from "@/components/public/memorization-workspace";
import { getCurrentProfile } from "@/lib/auth/get-session";
import {
  getLastMarkedVerse,
  getMemorizationStatus,
  getRecentChapterActivity,
} from "@/lib/db/queries/quran-memorization";
import { getRemarksForUser } from "@/lib/db/queries/recitation-remarks";
import { getChapters } from "@/lib/quran/queries";

export const metadata: Metadata = {
  title: "Mon parcours de mémorisation — Taalib",
  robots: { index: false, follow: false },
};

export default async function MemorisationPage({
  searchParams,
}: {
  searchParams: Promise<{ onglet?: string }>;
}) {
  const { onglet } = await searchParams;
  const defaultTab: MemorizationTab =
    onglet === "juz" || onglet === "sourates" ? onglet : "apercu";
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login?next=/memorisation");

  const [chapters, statusMap, recentActivity, remarks, lastVerse] =
    await Promise.all([
      getChapters(),
      getMemorizationStatus(profile.id),
      getRecentChapterActivity(profile.id),
      getRemarksForUser(profile.id),
      getLastMarkedVerse(profile.id),
    ]);

  return (
    <div className="animate-in fade-in duration-300">
      <h1 className="font-heading text-3xl font-semibold tracking-tight">
        Mon parcours de mémorisation
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Ta progression est mise à jour après chaque récitation.
      </p>

      <div className="mt-6">
        <MemorizationWorkspace
          chapters={chapters}
          statusMap={statusMap}
          recentActivity={recentActivity}
          remarks={remarks}
          lastVerseKey={lastVerse?.verseKey ?? null}
          defaultTab={defaultTab}
        />
      </div>
    </div>
  );
}
