"use client";

import { useState } from "react";
import { ChevronDown, MessageSquareText } from "lucide-react";

import { RemarkGroups } from "@/components/public/remark-groups";
import { Card } from "@/components/ui/card";
import type { QuranChapter } from "@/lib/quran/types";
import type { RecitationRemark } from "@/lib/quran/recitation-remarks";
import { cn } from "@/lib/utils";

// Les remarques laissées après les récitations, classées par sourate puis
// par verset : d'abord celles à travailler, les réglées repliées en bas.
export function RecitationRemarksPanel({
  remarks,
  chapters,
}: {
  remarks: RecitationRemark[];
  chapters: QuranChapter[];
}) {
  const [showResolved, setShowResolved] = useState(false);
  const open = remarks.filter((r) => r.resolvedAt === null);
  const resolved = remarks.filter((r) => r.resolvedAt !== null);

  return (
    <Card className="gap-4 p-5">
      <div className="flex items-center gap-2">
        <MessageSquareText className="size-4 text-muted-foreground" />
        <h2 className="font-heading text-lg font-semibold">
          Remarques de récitation
        </h2>
      </div>

      {remarks.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Les remarques sur tes récitations apparaîtront ici, classées par
          sourate et par verset.
        </p>
      ) : open.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Rien à retravailler pour le moment.
        </p>
      ) : (
        <RemarkGroups remarks={open} chapters={chapters} />
      )}

      {resolved.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setShowResolved((v) => !v)}
            aria-expanded={showResolved}
            className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
          >
            <ChevronDown
              className={cn("size-4 transition-transform", showResolved && "rotate-180")}
            />
            Remarques réglées ({resolved.length})
          </button>
          {showResolved && (
            <div className="mt-3 opacity-80">
              <RemarkGroups remarks={resolved} chapters={chapters} resolved />
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
