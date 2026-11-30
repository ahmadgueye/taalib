"use client";

import {
  useCallback,
  useMemo,
  useState,
  useSyncExternalStore,
  useTransition,
} from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Eraser,
  MessageSquarePlus,
  Pencil,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";

import type { MemorizationProgressLink } from "@/components/public/memorization-progress-bar";
import {
  QuranReader,
  type QuranReaderMarking,
} from "@/components/public/quran-reader";
import { RecitationStudentPicker } from "@/components/recitation/recitation-student-picker";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  addRemark,
  deleteRemark,
  setRemarkResolved,
  setVersesStatus,
  updateRemark,
} from "@/lib/actions/recitation";
import type { RecitationStudent } from "@/lib/db/queries/recitation-remarks";
import type { MemorizationStatus } from "@/lib/db/schema";
import { MEMORIZATION_STYLES } from "@/lib/quran/memorization";
import {
  compareRemarks,
  remarkVerseLabel,
  type RecitationRemark,
} from "@/lib/quran/recitation-remarks";
import type { QuranChapter } from "@/lib/quran/types";
import { cn } from "@/lib/utils";

type Selection = {
  from: number;
  // null : un seul verset touché pour l'instant (le prochain ferme la plage).
  to: number | null;
  // Mot touché dans le lecteur : la remarque le visera.
  word: number | null;
};

const STATUS_BUTTONS: { status: MemorizationStatus; label: string }[] = [
  { status: "maitrise", label: "Maîtrisé" },
  { status: "a_renforcer", label: "À renforcer" },
  { status: "en_cours", label: "En cours" },
];

function rangeOf(selection: Selection) {
  const end = selection.to ?? selection.from;
  return {
    from: Math.min(selection.from, end),
    to: Math.max(selection.from, end),
  };
}

const noopSubscribe = () => () => {};

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

// Mode marquage du lecteur pour un admin : le lecteur affiche le suivi de
// l'élève choisi, et un panneau (côté droit sur ordinateur, en bas sur
// téléphone) permet de marquer des plages de versets et de laisser des
// remarques. Tout s'enregistre au fil de l'eau, avec retour arrière en cas
// d'erreur.
export function RecitationMarker({
  student,
  students,
  initialStatus,
  initialRemarks,
  chapters,
  progressLink,
  ...readerProps
}: {
  student: RecitationStudent;
  students: RecitationStudent[];
  initialStatus: Record<string, MemorizationStatus>;
  initialRemarks: RecitationRemark[];
  chapters: QuranChapter[];
  progressLink: MemorizationProgressLink;
  initialPage: number;
  initialChapterId: number;
  initialVerseNumber: number;
  isAuthenticated: boolean;
  hasExplicitPosition: boolean;
}) {
  const [statusMap, setStatusMap] = useState(initialStatus);
  const [remarks, setRemarks] = useState(initialRemarks);
  const [chapterId, setChapterId] = useState(readerProps.initialChapterId);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [focusVerse, setFocusVerse] =
    useState<QuranReaderMarking["focusVerse"]>(null);
  const [panelOpen, setPanelOpen] = useState(true);
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState<{ id: string; body: string } | null>(
    null,
  );
  const [showResolved, setShowResolved] = useState(false);
  const [pending, startTransition] = useTransition();
  // Le panneau est rendu dans <body> : l'animation d'entrée de la page pose
  // une transformation sur un ancêtre, qui ferait de lui (et non de l'écran)
  // la référence de `position: fixed`. Portail seulement côté client.
  const isClient = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );

  const chapter = chapters.find((c) => c.id === chapterId) ?? chapters[0];

  const handleChapterChange = useCallback((id: number) => {
    setChapterId((previous) => {
      if (previous !== id) setSelection(null);
      return id;
    });
  }, []);

  const handleWordTap = useCallback(
    (verseKey: string, wordPosition: number | null) => {
      const verse = Number(verseKey.split(":")[1]);
      setSelection({ from: verse, to: verse, word: wordPosition });
      setPanelOpen(true);
    },
    [],
  );

  const marking = useMemo<QuranReaderMarking>(
    () => ({
      onWordTap: handleWordTap,
      onChapterChange: handleChapterChange,
      focusVerse,
      selection: selection
        ? { chapterId, ...rangeOf(selection), word: selection.word }
        : null,
    }),
    [handleWordTap, handleChapterChange, focusVerse, selection, chapterId],
  );

  function tapVerse(verse: number) {
    setSelection((current) => {
      if (current && current.to === null) {
        return { from: current.from, to: verse, word: null };
      }
      return { from: verse, to: null, word: null };
    });
    // Amène le lecteur au verset touché en premier.
    if (!selection || selection.to !== null) {
      setFocusVerse({ verseNumber: verse, nonce: Date.now() });
    }
  }

  function applyStatus(status: MemorizationStatus | null) {
    if (!selection) return;
    const { from, to } = rangeOf(selection);
    const previous = statusMap;
    const next = { ...statusMap };
    for (let v = from; v <= to; v++) {
      const key = `${chapterId}:${v}`;
      if (status === null) delete next[key];
      else next[key] = status;
    }
    setStatusMap(next);
    setSelection(null);

    startTransition(async () => {
      try {
        const result = await setVersesStatus(
          student.id,
          chapterId,
          from,
          to,
          status,
        );
        if (result.error) throw new Error(result.error);
      } catch (error) {
        setStatusMap(previous);
        toast.error(
          error instanceof Error ? error.message : "Le marquage a échoué.",
        );
      }
    });
  }

  function submitRemark() {
    const body = draft.trim();
    if (!body) {
      toast.error("La remarque est vide.");
      return;
    }
    const range = selection ? rangeOf(selection) : null;
    const word =
      selection && range && range.from === range.to ? selection.word : null;

    startTransition(async () => {
      try {
        const result = await addRemark({
          userId: student.id,
          chapterId,
          verseStart: range?.from ?? null,
          verseEnd: range?.to ?? null,
          wordPosition: word,
          body,
        });
        if (result.error || !result.remark) {
          throw new Error(result.error ?? "La remarque n'a pas été ajoutée.");
        }
        const remark = result.remark;
        setRemarks((prev) => [...prev, remark].sort(compareRemarks));
        if (word !== null && range) {
          setStatusMap((prev) => ({
            ...prev,
            [`${chapterId}:${range.from}`]: "a_renforcer",
          }));
        }
        setDraft("");
        setSelection(null);
        toast.success("Remarque ajoutée.");
      } catch (error) {
        toast.error(
          error instanceof Error
            ? error.message
            : "La remarque n'a pas été ajoutée.",
        );
      }
    });
  }

  function replaceRemark(remark: RecitationRemark) {
    setRemarks((prev) => prev.map((r) => (r.id === remark.id ? remark : r)));
  }

  function toggleResolved(remark: RecitationRemark) {
    startTransition(async () => {
      try {
        const result = await setRemarkResolved(
          remark.id,
          remark.resolvedAt === null,
        );
        if (result.error || !result.remark) throw new Error(result.error);
        replaceRemark(result.remark);
      } catch (error) {
        toast.error(
          error instanceof Error && error.message
            ? error.message
            : "La remarque n'a pas été modifiée.",
        );
      }
    });
  }

  function saveEdit() {
    if (!editing) return;
    const { id, body } = editing;
    startTransition(async () => {
      try {
        const result = await updateRemark(id, body);
        if (result.error || !result.remark) throw new Error(result.error);
        replaceRemark(result.remark);
        setEditing(null);
      } catch (error) {
        toast.error(
          error instanceof Error && error.message
            ? error.message
            : "La remarque n'a pas été modifiée.",
        );
      }
    });
  }

  function removeRemark(remark: RecitationRemark) {
    if (!window.confirm("Supprimer cette remarque ?")) return;
    startTransition(async () => {
      try {
        const result = await deleteRemark(remark.id);
        if (result.error) throw new Error(result.error);
        setRemarks((prev) => prev.filter((r) => r.id !== remark.id));
      } catch (error) {
        toast.error(
          error instanceof Error && error.message
            ? error.message
            : "La remarque n'a pas été supprimée.",
        );
      }
    });
  }

  const chapterRemarks = remarks.filter((r) => r.chapterId === chapterId);
  const openRemarks = chapterRemarks.filter((r) => r.resolvedAt === null);
  const resolvedRemarks = chapterRemarks.filter((r) => r.resolvedAt !== null);

  const range = selection ? rangeOf(selection) : null;
  const selectionLabel = !selection
    ? "Toute la sourate"
    : range && range.from === range.to
      ? selection.word !== null
        ? `Verset ${range.from}, mot ${selection.word}`
        : `Verset ${range.from}`
      : `Versets ${range?.from} à ${range?.to}`;

  const toolbarExtra = (
    <div className="flex items-center gap-1 rounded-md bg-primary/10 py-0.5 pr-0.5 pl-2 text-sm">
      <span className="max-w-40 truncate">
        Tu marques pour : <span className="font-medium">{student.name}</span>
      </span>
      <RecitationStudentPicker
        students={students}
        label="Changer"
        variant="ghost"
      />
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Quitter le marquage"
        render={<Link href={`/coran?sourate=${chapterId}`} />}
        nativeButton={false}
      >
        <X />
      </Button>
    </div>
  );

  function renderRemark(remark: RecitationRemark) {
    const isEditing = editing?.id === remark.id;
    return (
      <li
        key={remark.id}
        className="space-y-1.5 border-t py-2 first:border-t-0"
      >
        <p className="text-xs text-muted-foreground">
          {remarkVerseLabel(remark)} · {formatDate(remark.createdAt)}
          {remark.resolvedAt && ` · réglée le ${formatDate(remark.resolvedAt)}`}
        </p>
        {isEditing ? (
          <div className="space-y-2">
            <Textarea
              value={editing.body}
              onChange={(e) =>
                setEditing({ id: remark.id, body: e.target.value })
              }
              rows={3}
            />
            <div className="flex gap-2">
              <Button size="sm" onClick={saveEdit} disabled={pending}>
                Enregistrer
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setEditing(null)}
              >
                Annuler
              </Button>
            </div>
          </div>
        ) : (
          <p className="text-sm whitespace-pre-line">{remark.body}</p>
        )}
        {!isEditing && (
          <div className="flex flex-wrap gap-1">
            <Button
              size="xs"
              variant="outline"
              className="gap-1"
              onClick={() => toggleResolved(remark)}
              disabled={pending}
            >
              {remark.resolvedAt ? <RotateCcw /> : <Check />}
              {remark.resolvedAt ? "Rouvrir" : "Réglée"}
            </Button>
            <Button
              size="xs"
              variant="ghost"
              className="gap-1"
              onClick={() => setEditing({ id: remark.id, body: remark.body })}
            >
              <Pencil />
              Modifier
            </Button>
            <Button
              size="xs"
              variant="ghost"
              className="gap-1 text-destructive"
              onClick={() => removeRemark(remark)}
              disabled={pending}
            >
              <Trash2 />
              Supprimer
            </Button>
          </div>
        )}
      </li>
    );
  }

  return (
    <>
      <QuranReader
        {...readerProps}
        chapters={chapters}
        memorizationStatus={statusMap}
        remarks={remarks}
        marking={marking}
        toolbarExtra={toolbarExtra}
        progressLink={progressLink}
      />

      {isClient &&
        createPortal(
          <aside
            aria-label="Marquage de la récitation"
            className={cn(
              // Sur téléphone, au-dessus de la barre d'onglets du bas (masquée à
              // partir de sm).
              "fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 flex flex-col rounded-t-xl border bg-background shadow-lg sm:bottom-0",
              // Sur ordinateur, juste sous la barre d'outils du lecteur (sa
              // position est mesurée par le lecteur), à la hauteur du contenu.
              "md:inset-x-auto md:top-[calc(var(--quran-toolbar-bottom,9rem)+0.75rem)] md:right-4 md:bottom-auto md:w-96 md:rounded-xl",
              "md:max-h-[calc(100vh-var(--quran-toolbar-bottom,9rem)-1.5rem)]",
              panelOpen && "max-h-[50vh]",
            )}
          >
            <button
              type="button"
              className="flex items-center justify-between gap-2 px-4 py-3 text-left"
              onClick={() => setPanelOpen((open) => !open)}
              aria-expanded={panelOpen}
            >
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">
                  {chapter.id}. {chapter.nameSimple} · {student.name}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {selection ? selectionLabel : "Touche un verset ou un mot"}
                  {openRemarks.length > 0 &&
                    ` · ${openRemarks.length} remarque${openRemarks.length > 1 ? "s" : ""} ouverte${openRemarks.length > 1 ? "s" : ""}`}
                </span>
              </span>
              {panelOpen ? (
                <ChevronDown className="size-4" />
              ) : (
                <ChevronUp className="size-4" />
              )}
            </button>

            {panelOpen && (
              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-4">
                <div>
                  <div className="grid grid-cols-10 gap-1">
                    {Array.from({ length: chapter.versesCount }, (_, i) => {
                      const verse = i + 1;
                      const status = statusMap[`${chapterId}:${verse}`];
                      const selected =
                        range !== null &&
                        verse >= range.from &&
                        verse <= range.to;
                      return (
                        <button
                          key={verse}
                          type="button"
                          onClick={() => tapVerse(verse)}
                          aria-pressed={selected}
                          aria-label={`Verset ${verse}${status ? `, ${MEMORIZATION_STYLES[status].label}` : ""}`}
                          className={cn(
                            "h-8 rounded-md border text-xs tabular-nums transition-colors",
                            status
                              ? cn(
                                  MEMORIZATION_STYLES[status].solid,
                                  "border-transparent text-white",
                                )
                              : "bg-muted/40 text-muted-foreground hover:bg-muted",
                            selected &&
                              "ring-2 ring-primary ring-offset-1 ring-offset-background",
                          )}
                        >
                          {verse}
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">
                    {selection && selection.to === null
                      ? `Verset ${selection.from} : touche le dernier verset de la plage, ou applique un statut.`
                      : "Touche un premier puis un dernier verset pour choisir une plage."}
                  </p>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {STATUS_BUTTONS.map(({ status, label }) => (
                    <Button
                      key={status}
                      size="sm"
                      variant="outline"
                      className="gap-1.5"
                      disabled={!selection}
                      onClick={() => applyStatus(status)}
                    >
                      <span
                        className={cn(
                          "size-2.5 rounded-full",
                          MEMORIZATION_STYLES[status].solid,
                        )}
                      />
                      {label}
                    </Button>
                  ))}
                  <Button
                    size="sm"
                    variant="ghost"
                    className="gap-1.5"
                    disabled={!selection}
                    onClick={() => applyStatus(null)}
                  >
                    <Eraser />
                    Effacer
                  </Button>
                  {selection && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setSelection(null)}
                    >
                      Désélectionner
                    </Button>
                  )}
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-medium text-muted-foreground">
                    Remarque · {selectionLabel}
                  </p>
                  <Textarea
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    rows={2}
                    placeholder="Confusion avec le verset 34, attention au madd…"
                  />
                  <Button
                    size="sm"
                    className="gap-1.5"
                    onClick={submitRemark}
                    disabled={pending || draft.trim() === ""}
                  >
                    <MessageSquarePlus />
                    Ajouter la remarque
                  </Button>
                </div>

                <div>
                  <p className="text-xs font-medium text-muted-foreground">
                    Remarques sur cette sourate
                  </p>
                  {openRemarks.length === 0 ? (
                    <p className="py-2 text-sm text-muted-foreground">
                      Aucune remarque ouverte.
                    </p>
                  ) : (
                    <ul>{openRemarks.map(renderRemark)}</ul>
                  )}
                  {resolvedRemarks.length > 0 && (
                    <div className="mt-1">
                      <Button
                        size="xs"
                        variant="ghost"
                        onClick={() => setShowResolved((v) => !v)}
                      >
                        {showResolved ? "Masquer" : "Voir"} les remarques
                        réglées ({resolvedRemarks.length})
                      </Button>
                      {showResolved && (
                        <ul className="opacity-80">
                          {resolvedRemarks.map(renderRemark)}
                        </ul>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </aside>,
          document.body,
        )}
    </>
  );
}
